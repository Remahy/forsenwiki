import { beforeEach, expect, test, vi } from 'vitest';

import { deleteContent } from '#lib/db/content/delete.js';
import { POST } from './+server';
import { DELETE } from './[hash]/+server';

const HASH = 'a'.repeat(64);

const state = vi.hoisted(() => ({
	blocked: new Map<string, string>(),
	rows: ['content'],
	deleteFile: vi.fn(),
}));

vi.mock('#lib/prisma.server.js', () => ({
	default: {
		blockedFile: {
			upsert: async ({ create }: { create: { hash: string; reason: string } }) =>
				state.blocked.set(create.hash, create.reason),
			deleteMany: async ({ where }: { where: { hash: string } }) => ({
				count: Number(state.blocked.delete(where.hash)),
			}),
		},
		content: { findUnique: async () => (state.rows.length ? { id: state.rows[0] } : null) },
	},
}));
vi.mock('#lib/db/content/delete.js', () => ({ deleteContent: vi.fn(async () => ({})) }));
vi.mock('#lib/db/activity/emit.js', () => ({ emitActivity: vi.fn() }));
vi.mock('#lib/s3/storage.server.js', () => ({ storage: { delete: state.deleteFile } }));

const getLocals = (isModerator: boolean) => ({
	isModerator,
	auth: async () => ({ user: { id: 'mod' } }),
});
const block = (body: object, isModerator = true) =>
	POST({ request: { json: async () => body }, locals: getLocals(isModerator) } as never);
const unblock = (isModerator = true) =>
	DELETE({ params: { hash: HASH }, locals: getLocals(isModerator) } as never);

beforeEach(() => {
	vi.clearAllMocks();
	state.blocked.clear();
	state.rows = ['content'];
	state.deleteFile.mockResolvedValue(undefined);
});

test('only moderators can block a file or undo it', async () => {
	await expect(block({ hash: HASH, reason: 'Spam' }, false)).rejects.toMatchObject({ status: 401 });
	await expect(unblock(false)).rejects.toMatchObject({ status: 401 });
	expect(state.blocked.size).toBe(0);
});

test('a blocked file is deleted, also if articles use it', async () => {
	await block({ hash: HASH, reason: ' Spam ' });

	expect(state.blocked.get(HASH)).toBe('Spam');
	expect(state.deleteFile).toHaveBeenCalledExactlyOnceWith(HASH);
	expect(deleteContent).toHaveBeenCalledExactlyOnceWith('content', 'mod', { isForced: true });

	expect(await (await unblock()).json()).toEqual({ hash: HASH });
	await expect(unblock()).rejects.toMatchObject({ status: 404 });
});

test('a file that this wiki does not have can be blocked in advance', async () => {
	state.rows = [];
	await block({ hash: HASH, reason: 'Spam' });

	expect(state.blocked.has(HASH)).toBe(true);
	expect(deleteContent).not.toHaveBeenCalled();
});

test('moderators can try again while storage is down, the file is refused already', async () => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
	state.deleteFile.mockRejectedValue(new Error('down'));

	await expect(block({ hash: HASH, reason: 'Spam' })).rejects.toMatchObject({ status: 500 });
	expect(state.blocked.has(HASH)).toBe(true);
	expect(deleteContent).not.toHaveBeenCalled();
});

test.each([
	[{ hash: `link:${HASH}`, reason: 'Spam' }],
	[{ hash: HASH, reason: ' ' }],
	[{ hash: HASH }],
	[{ hash: HASH, reason: 'a'.repeat(256) }],
])('%o is not a block', async (body) => {
	await expect(block(body)).rejects.toMatchObject({ status: 400 });
	expect(state.blocked.size).toBe(0);
});
