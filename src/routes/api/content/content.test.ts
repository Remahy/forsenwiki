import { beforeEach, expect, test, vi } from 'vitest';

import { createUploadLinks } from '$lib/db/uploadLink/create';
import { UploadLimitError } from '$lib/errors/UploadLimit';
import { checkUpload } from '$lib/s3/checkUpload.server';
import { _validateContent } from './validate/+server';
import { POST } from './+server';

type Data = Record<string, unknown>;

const db = vi.hoisted(() => ({
	created: [] as Data[],
	claimed: [] as { where: Data; data: Data }[],
	isTaken: false,
}));

vi.mock('$env/dynamic/private', () => ({ env: { CLOUDFLARE_R2_SECRET_ACCESS_KEY: 'secret' } }));
vi.mock('$lib/prisma.server', () => {
	const tx = {
		content: {
			create: async ({ data }: { data: Data }) => {
				db.created.push(data);

				return { id: 'new', ...data };
			},
			updateManyAndReturn: async (args: { where: Data; data: Data }) => {
				db.claimed.push(args);

				return db.isTaken ? [] : [{ id: args.where.id, contentType: 'image/png' }];
			},
		},
	};

	return { default: { $transaction: (run: (client: typeof tx) => unknown) => run(tx) } };
});
vi.mock('$lib/db/uploadLink/create', () => ({ createUploadLinks: vi.fn() }));
vi.mock('./validate/+server', () => ({ _validateContent: vi.fn() }));
vi.mock('$lib/s3/checkUpload.server', () => ({ checkUpload: vi.fn() }));
vi.mock('$lib/s3/index.server', () => ({
	getPresignedURL: vi.fn(async (_file: unknown, key: string, metadata: object) => ({
		presignedUrl: `https://storage.example/${key}`,
		metadata,
	})),
}));

const unfinished = {
	id: 'row',
	hash: 'hash',
	authorId: 'other',
	contentType: 'image/png',
	metadata: { userid: 'other', name: 'old', mimetype: 'kept' },
	createdTimestamp: new Date('2026-12-01T00:00:00Z'),
};

const upload = async (row: typeof unfinished | null) => {
	vi.mocked(_validateContent).mockResolvedValueOnce({
		status: 200,
		errors: [],
		files: [
			{
				index: 0,
				name: 'forsen.png',
				hash: 'hash',
				type: 'image',
				contentType: 'image/png',
				contentLength: 5,
				mimetypeMetadata: {},
				unfinished: row,
			},
		],
	} as never);

	const response = await POST({
		request: new Request('http://localhost/api/content', { method: 'POST', body: '[]' }),
		locals: {
			isBlocked: false,
			isModerator: false,
			auth: async () => ({ user: { id: 'user', name: 'user' } }),
		},
	} as never);

	return response.json();
};

beforeEach(() => {
	db.created = [];
	db.claimed = [];
	db.isTaken = false;
	vi.mocked(checkUpload).mockReset();
	vi.mocked(createUploadLinks).mockReset();
});

test('a new file gets a row and a link', async () => {
	expect(await upload(null)).toEqual([
		expect.objectContaining({ url: 'https://storage.example/hash' }),
	]);
	expect(db.created).toHaveLength(1);
	expect(checkUpload).not.toHaveBeenCalled();
});

test('an upload that never reached storage gets a new link for the same row', async () => {
	vi.mocked(checkUpload).mockResolvedValueOnce({ type: 'missing' });

	const [entry] = await upload(unfinished);

	expect(entry).toMatchObject({ url: 'https://storage.example/hash', metadata: { id: 'row' } });
	expect(db.created).toEqual([]);

	const [{ where, data }] = db.claimed;

	expect(where).toMatchObject({
		id: 'row',
		authorId: 'other',
		createdTimestamp: unfinished.createdTimestamp,
		activities: { none: {} },
		usedIn: { none: {} },
	});
	expect(data).toMatchObject({ authorId: 'user', name: 'forsen.png', contentLength: 5 });
	expect(Date.now() - (data.createdTimestamp as Date).getTime()).toBeLessThan(10_000);
});

test('an upload that is in storage gets no link and keeps what is known about the file', async () => {
	vi.mocked(checkUpload).mockResolvedValueOnce({ type: 'ok' });

	expect(await upload(unfinished)).toEqual([
		{ index: 0, url: null, contentType: 'image/png', name: 'forsen.png', metadata: { id: 'row' } },
	]);

	const [{ data }] = db.claimed;

	expect(data).toMatchObject({
		authorId: 'user',
		metadata: { userid: 'user', name: 'forsen.png', mimetype: 'kept' },
	});
	expect(data).not.toHaveProperty('contentLength');
});

test('an upload whose stored file is refused starts over', async () => {
	vi.mocked(checkUpload).mockResolvedValueOnce({ type: 'refused', message: 'Wrong type.' });

	const [entry] = await upload(unfinished);

	expect(entry).toMatchObject({ url: 'https://storage.example/hash', metadata: { id: 'new' } });
	expect(db.claimed).toEqual([]);
});

test('an upload that was finished or claimed in the meantime is not taken over', async () => {
	vi.mocked(checkUpload).mockResolvedValueOnce({ type: 'missing' });
	db.isTaken = true;

	await expect(upload(unfinished)).rejects.toMatchObject({
		status: 500,
		body: { message: '"forsen.png" was just uploaded or changed. Try again.' },
	});
});

test('only files that get a link count towards the limits', async () => {
	await upload(null);

	expect(vi.mocked(createUploadLinks).mock.lastCall?.[1]).toMatchObject({
		userId: 'user',
		isModerator: false,
		files: [{ hash: 'hash', contentLength: 5 }],
	});

	vi.mocked(checkUpload).mockResolvedValueOnce({ type: 'ok' });
	await upload(unfinished);

	expect(vi.mocked(createUploadLinks).mock.lastCall?.[1].files).toEqual([]);
});

test('a request over a limit is refused as a whole, with the reason', async () => {
	vi.mocked(createUploadLinks).mockRejectedValueOnce(UploadLimitError('Too many files.'));

	await expect(upload(null)).rejects.toMatchObject({
		status: 429,
		body: { message: JSON.stringify([{ index: -1, message: 'Too many files.' }]) },
	});
	expect(db.created).toEqual([]);
});
