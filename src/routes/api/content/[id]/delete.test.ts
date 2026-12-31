import { expect, test, vi } from 'vitest';

import { deleteContent } from '#lib/db/content/delete.js';
import { DELETE } from './+server';

vi.mock('#lib/prisma.server.js', () => ({
	default: {
		content: { findFirst: async () => ({ hash: 'hash', authorId: 'user', type: 'image' }) },
	},
}));
vi.mock('#lib/db/content/delete.js', () => ({
	deleteContent: vi.fn(async (id: string) => ({ content: { id, hash: 'hash' }, activity: null })),
}));
const { deleteFile, clearCache } = vi.hoisted(() => ({ deleteFile: vi.fn(), clearCache: vi.fn() }));
vi.mock('#lib/s3/storage.server.js', () => ({ storage: { delete: deleteFile, clearCache } }));
vi.mock('#lib/db/activity/emit.js', () => ({ emitActivity: vi.fn() }));

const remove = (isBlocked: boolean) =>
	DELETE({
		params: { id: 'content' },
		locals: {
			isBlocked,
			isModerator: false,
			auth: async () => ({ user: { id: 'user', name: 'user' } }),
		},
	} as never);

test('blocked users cannot delete their uploads, others can', async () => {
	await expect(remove(true)).rejects.toMatchObject({ status: 401 });
	expect(deleteContent).not.toHaveBeenCalled();
	expect(deleteFile).not.toHaveBeenCalled();

	expect(await (await remove(false)).json()).toEqual({ id: 'content', hash: 'hash' });
	expect(deleteFile).toHaveBeenCalledExactlyOnceWith('hash');
	expect(clearCache).toHaveBeenCalledExactlyOnceWith('hash');
});
