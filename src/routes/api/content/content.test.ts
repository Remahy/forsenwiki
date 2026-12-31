import { beforeEach, expect, test, vi } from 'vitest';

import { createUploadLinks } from '#lib/db/uploadLink/create.js';
import { markAsNSFW } from '#lib/db/content/description.js';
import { UploadLimitError } from '#lib/errors/UploadLimit.js';
import { checkUpload } from '#lib/s3/checkUpload.server.js';
import { _validateContent } from './validate/+server';
import { POST } from './+server';

type Data = Record<string, unknown>;

const UPLOAD = { url: 'https://storage.example/hash', headers: {} };

const db = vi.hoisted(() => ({
	created: [] as Data[],
	claimed: [] as { where: Data; data: Data }[],
	isTaken: false,
	isSaving: false,
	wasSavedFirst: false,
	isNSFW: false,
}));

vi.mock('#lib/prisma.server.js', () => {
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

	return {
		default: {
			$transaction: async (run: (client: typeof tx) => unknown) => {
				db.isSaving = true;

				try {
					return await run(tx);
				} finally {
					db.isSaving = false;
				}
			},
		},
	};
});
vi.mock('#lib/db/uploadLink/create.js', () => ({ createUploadLinks: vi.fn() }));
vi.mock('#lib/db/content/description.js', () => ({ markAsNSFW: vi.fn() }));
vi.mock('./validate/+server', () => ({ _validateContent: vi.fn() }));
vi.mock('#lib/s3/checkUpload.server.js', () => ({ checkUpload: vi.fn() }));
vi.mock('#lib/s3/storage.server.js', () => ({
	storage: {
		getUpload: async ({ hash }: { hash: string }) => {
			db.wasSavedFirst = !db.isSaving;

			return {
				upload: { url: `https://storage.example/${hash}`, headers: {} },
				isNSFW: db.isNSFW,
			};
		},
	},
}));

const unfinished = {
	id: 'row',
	hash: 'hash',
	authorId: 'other',
	contentType: 'image/png',
	metadata: { userid: 'other', name: 'old', mimetype: 'kept' },
	createdTimestamp: new Date('2026-12-01T00:00:00Z'),
};

const upload = async (row: typeof unfinished | null, isStored = false) => {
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
				metadata: {},
				unfinished: row,
				isStored,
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
	db.isNSFW = false;
	vi.mocked(markAsNSFW).mockClear();
	vi.mocked(checkUpload).mockReset();
	vi.mocked(createUploadLinks).mockReset();
});

test('a new file gets a row and a link', async () => {
	expect(await upload(null)).toEqual([
		{ index: 0, id: 'new', name: 'forsen.png', contentType: 'image/png', upload: UPLOAD },
	]);
	expect(db.created).toHaveLength(1);
	expect(db.wasSavedFirst).toBe(true);
	expect(checkUpload).not.toHaveBeenCalled();
});

test('a file that another wiki marked as NSFW is marked here too', async () => {
	await upload(null);
	expect(markAsNSFW).not.toHaveBeenCalled();

	db.isNSFW = true;
	await upload(null);
	expect(markAsNSFW).toHaveBeenCalledWith(['new']);
});

test('an upload that never reached storage gets a new link for the same row', async () => {
	vi.mocked(checkUpload).mockResolvedValueOnce({ type: 'missing' });

	const [entry] = await upload(unfinished);

	expect(entry).toMatchObject({ id: 'row', upload: UPLOAD });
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
		{ index: 0, id: 'row', name: 'forsen.png', contentType: 'image/png', upload: null },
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

	expect(entry).toMatchObject({ id: 'new', upload: UPLOAD });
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

	await upload(null, true);

	expect(vi.mocked(createUploadLinks).mock.lastCall?.[1].files).toEqual([
		{ hash: 'hash', contentLength: 0 },
	]);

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
