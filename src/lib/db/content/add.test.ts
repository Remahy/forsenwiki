import { beforeEach, expect, test, vi } from 'vitest';

import { createUploadLinks } from '#lib/db/uploadLink/create.js';
import { UploadLimitError } from '#lib/errors/UploadLimit.js';
import { createAddedContents, getAddedFiles } from './add';
import { markAsNSFW } from './description';

const add = vi.hoisted(() => vi.fn());

vi.mock('#lib/prisma.server.js', () => ({
	default: {
		content: { findMany: async () => [{ hash: 'known' }] },
		blockedFile: { findMany: async () => [{ hash: 'blocked', reason: 'Spam' }] },
	},
}));
vi.mock('#lib/s3/storage.server.js', () => ({ storage: { add } }));
vi.mock('#lib/db/uploadLink/create.js', () => ({ createUploadLinks: vi.fn() }));
vi.mock('./description', () => ({ markAsNSFW: vi.fn() }));

const FILE = {
	type: 'image' as const,
	contentType: 'image/png',
	metadata: { mimetype: '{}' },
	name: 'forsen E',
	contentLength: 5,
	isNSFW: false,
};

const createManyAndReturn = vi.fn();
const tx = { content: { createManyAndReturn } } as never;
const files = [
	{ ...FILE, id: 'a', hash: 'hash-a' },
	{ ...FILE, id: 'b', hash: 'hash-b', isNSFW: true },
	{ ...FILE, id: 'c', hash: 'hash-c', isNSFW: true },
];

const create = () => createAddedContents(tx, { files, userId: 'user', isModerator: false });

beforeEach(() => {
	vi.clearAllMocks();
	createManyAndReturn.mockResolvedValue([{ id: 'a' }, { id: 'b' }]);
});

test('only files that this wiki does not have or block are added, if another wiki has them', async () => {
	add.mockImplementation(async ({ hash }) => (hash === 'elsewhere' ? FILE : null));

	const added = await getAddedFiles(['known', 'blocked', 'elsewhere', 'nowhere'], 'user');

	expect(add).toHaveBeenCalledTimes(2);
	expect(added).toEqual([{ ...FILE, hash: 'elsewhere', id: add.mock.calls[0][0].contentId }]);
});

test('an article can be saved when the other wikis cannot be asked', async () => {
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	add.mockRejectedValueOnce(new Error('down'));
	add.mockResolvedValueOnce(FILE);

	expect(await getAddedFiles(['one', 'two'], 'user')).toMatchObject([{ hash: 'two' }]);
});

test('an added file belongs to whoever saved the article, and counts as a file but not as data', async () => {
	await create();

	expect(createManyAndReturn.mock.lastCall![0].data[0]).toEqual({
		id: 'a',
		hash: 'hash-a',
		name: 'forsen E',
		type: 'image',
		contentType: 'image/png',
		contentLength: 5,
		metadata: { userid: 'user', name: 'forsen_e', mimetype: '{}' },
		authorId: 'user',
	});
	expect(vi.mocked(createUploadLinks).mock.lastCall![1]).toEqual({
		userId: 'user',
		isModerator: false,
		files: files.map(({ hash }) => ({ hash, contentLength: 0 })),
	});
});

test('the NSFW mark is kept, except for a file that was just added by someone else', async () => {
	await create();

	expect(markAsNSFW).toHaveBeenCalledWith(['b'], tx);
});

test('someone over the limit sees that these files count too', async () => {
	vi.mocked(createUploadLinks).mockRejectedValueOnce(UploadLimitError('Too many files.'));

	await expect(create()).rejects.toMatchObject({
		status: 429,
		body: { message: 'Files from other wikis count as uploads. Too many files.' },
	});
	expect(createManyAndReturn).not.toHaveBeenCalled();
});
