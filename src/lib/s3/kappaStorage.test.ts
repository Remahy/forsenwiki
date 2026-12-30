// @vitest-environment node
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { createKappaStorage } from './kappaStorage.server';
import { LIMITS } from './limits.server';

const HASH = 'a'.repeat(64);

vi.mock('$app/environment', () => ({ building: false }));
vi.mock('$env/dynamic/private', () => ({
	env: {
		AUTH_KAPPA_ID: 'wiki',
		AUTH_KAPPA_SECRET: 'secret',
		AUTH_KAPPA_ISSUER: 'https://login.example/api/auth',
	},
}));
vi.mock('$lib/prisma.server', () => ({
	default: {
		account: {
			findFirst: async ({ where }: { where: { userId: string } }) =>
				where.userId === 'user' ? { providerAccountId: 'kappa-user' } : null,
		},
	},
}));

const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();

const answer = (body: object, status = 200) =>
	fetchMock.mockResolvedValueOnce(Response.json(body, { status }));

const getStorage = async () => {
	answer(LIMITS);
	const storage = createKappaStorage();
	await vi.waitFor(() => expect(storage.getLimits()).toEqual(LIMITS));

	return storage;
};

const file = {
	name: 'forsen.png',
	mimetype: 'image/png',
	contentLength: 1,
	fileSnippet: 'AA==',
	hash: HASH,
	type: 'image' as const,
	contentType: 'image/png',
	metadata: { mimetype: '{}' },
};
const claim = { contentId: 'content', userId: 'user', isModerator: false };

beforeEach(() => {
	fetchMock.mockReset();
	vi.stubGlobal('fetch', fetchMock);
	vi.spyOn(console, 'log').mockImplementation(() => {});
	vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
	vi.useRealTimers();
});

test('uploads are off until the limits could be read, and they are read once', async () => {
	vi.useFakeTimers();
	fetchMock.mockRejectedValueOnce(new Error('down'));
	answer({ message: 'File storage is not set up.' }, 503);
	answer(LIMITS);

	const { getLimits } = createKappaStorage();

	await vi.advanceTimersByTimeAsync(10_000);
	expect(getLimits()).toBeNull();

	await vi.advanceTimersByTimeAsync(10_000);
	expect(getLimits()).toEqual(LIMITS);

	await vi.advanceTimersByTimeAsync(60_000);
	expect(fetchMock).toHaveBeenCalledTimes(3);
	expect(console.warn).toHaveBeenCalledOnce();
});

test('a file is checked with the ID and secret of the wiki', async () => {
	const { check } = await getStorage();
	answer({
		isStored: true,
		contentType: 'image/png',
		width: 640,
		height: 480,
		detection: { source: 'file-type', label: 'png' },
	});

	expect(await check(file, true)).toEqual({
		type: 'image',
		contentType: 'image/png',
		isStored: true,
		metadata: {
			mimetype: '{"source":"file-type","label":"png"}',
			dimensions: '{"width":640,"height":480}',
		},
	});

	const [url, { headers, body }] = fetchMock.mock.lastCall!;

	expect(url).toBe('https://login.example/api/files/check');
	expect(headers).toMatchObject({ Authorization: `Basic ${btoa('wiki:secret')}` });
	expect(JSON.parse(body as string)).toEqual({
		hash: HASH,
		size: 1,
		start: 'AA==',
		isModerator: true,
	});
});

test('a refused file has a message, any other answer is an error', async () => {
	const { check } = await getStorage();

	answer({ message: 'Unsupported file type.' }, 422);
	expect(await check(file, false)).toEqual({ error: 'Unsupported file type.' });

	answer({ message: 'Unknown wiki or wrong secret.' }, 401);
	await expect(check(file, false)).rejects.toThrow('files/check failed: 401');
});

test('a claim says who uploads it, and has no link if the file is already there', async () => {
	const { getUpload } = await getStorage();
	const upload = { url: 'https://storage.example', headers: {} };

	answer({ upload, isNSFW: false });
	expect(await getUpload(file, claim)).toEqual({ upload, isNSFW: false });
	expect(JSON.parse(fetchMock.mock.lastCall![1].body as string)).toEqual({
		hash: HASH,
		size: 1,
		start: 'AA==',
		isModerator: false,
		contentId: 'content',
		name: 'forsen.png',
		uploaderId: 'kappa-user',
		authorId: 'user',
	});

	answer({ upload: null, isNSFW: true });
	expect(await getUpload(file, { ...claim, userId: 'unknown' })).toEqual({
		upload: null,
		isNSFW: true,
	});
	expect(JSON.parse(fetchMock.mock.lastCall![1].body as string)).toMatchObject({
		uploaderId: null,
		authorId: 'unknown',
	});
});

test('a file of another wiki is added by its hash', async () => {
	const { add } = await getStorage();
	const request = { hash: HASH, contentId: 'content', userId: 'user' };

	answer({
		contentType: 'image/png',
		size: 5,
		width: 640,
		height: 480,
		detection: { source: 'file-type', label: 'png' },
		name: 'forsenE',
		isNSFW: true,
	});
	expect(await add(request)).toEqual({
		type: 'image',
		contentType: 'image/png',
		contentLength: 5,
		metadata: {
			mimetype: '{"source":"file-type","label":"png"}',
			dimensions: '{"width":640,"height":480}',
		},
		name: 'forsenE',
		isNSFW: true,
	});
	expect(JSON.parse(fetchMock.mock.lastCall![1].body as string)).toEqual({
		hash: HASH,
		contentId: 'content',
		uploaderId: 'kappa-user',
		authorId: 'user',
	});

	answer({ message: 'The file is not in storage.' }, 404);
	expect(await add(request)).toBeNull();
});

test('files of other wikis are found, with the names of those wikis', async () => {
	const { search } = await getStorage();
	const request = {
		query: 'forsen',
		types: ['image' as const],
		order: 'newest' as const,
		after: null,
	};
	const file = {
		hash: HASH,
		name: 'forsenE',
		contentType: 'image/png',
		isNSFW: false,
		createdAt: '2026-12-30T10:00:00.000Z',
	};
	const wikis = [{ name: 'nymn.kappa.wiki', url: 'https://nymn.kappa.wiki' }];

	answer({ files: [{ ...file, size: 5, width: 640, height: 480, wikis }], next: 'next' });
	expect(await search!(request)).toEqual({
		files: [{ ...file, type: 'image', wikis: ['nymn.kappa.wiki'] }],
		next: 'next',
	});
	expect(JSON.parse(fetchMock.mock.lastCall![1].body as string)).toEqual(request);
});

test('a list is sent in parts, files missing from storage are not counted, and blocked ones are answered', async () => {
	const { saveList } = await getStorage();
	const listed = {
		hash: HASH,
		contentId: 'content',
		name: 'forsenE',
		isNSFW: false,
		uploaderId: null,
		authorId: 'user',
		createdAt: new Date('2026-03-24T10:00:00.000Z'),
	};
	async function* getBatches() {
		yield [listed, listed];
		yield [listed];
	}
	const startedAt = '2026-12-30T10:00:00.000Z';

	const blocked = [{ hash: HASH, reason: 'Spam' }];

	answer({ startedAt, missing: [], blocked: [], refused: [] });
	answer({ startedAt, missing: [HASH], blocked, refused: [] });
	answer({ removed: 0 });
	expect(await saveList!(getBatches())).toEqual(blocked);
	expect(console.warn).not.toHaveBeenCalled();

	const requests = fetchMock.mock.calls
		.slice(1)
		.map(([url, { body }]) => ({ url, body: JSON.parse(body as string) }));

	expect(requests.map(({ body }) => body.startedAt)).toEqual([null, startedAt, startedAt]);
	expect(requests[0].body.files[0].createdAt).toBe('2026-03-24T10:00:00.000Z');
	expect(requests[2]).toEqual({
		url: 'https://login.example/api/files/list/finish',
		body: { startedAt, total: 2 },
	});

	answer({ startedAt, missing: [], blocked: [], refused: [] });
	answer({ startedAt, missing: [], blocked: [], refused: [] });
	answer({ message: 'Only 2 of 3 files arrived.' }, 409);
	await expect(saveList!(getBatches())).rejects.toThrow('Only 2 of 3 files arrived.');
});

test('only a file that was not claimed or not uploaded counts as missing', async () => {
	const { confirm } = await getStorage();
	const confirmed = { hash: HASH, contentType: 'image/png' };

	answer({ contentType: 'image/png' });
	expect(await confirm(confirmed)).toEqual({ type: 'ok' });

	for (const status of [404, 409]) {
		answer({ message: 'Not here.' }, status);
		expect(await confirm(confirmed)).toEqual({ type: 'missing' });
	}

	answer({ message: 'Unsupported file type.' }, 422);
	expect(await confirm(confirmed)).toEqual({
		type: 'refused',
		message: 'Unsupported file type.',
	});

	answer({ message: 'Internal Error' }, 500);
	await expect(confirm(confirmed)).rejects.toThrow('500');
});
