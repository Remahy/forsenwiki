import { expect, test, vi } from 'vitest';

import { emitActivity } from '#lib/db/activity/emit.js';
import { deleteContent } from '#lib/db/content/delete.js';
import { removeBlockedFiles } from './remove';

vi.mock('#lib/prisma.server.js', () => ({
	default: {
		content: {
			findUnique: async ({ where }: { where: { hash: string } }) =>
				where.hash === 'gone' ? null : { id: `${where.hash}-id` },
		},
	},
}));
vi.mock('#lib/db/activity/emit.js', () => ({ emitActivity: vi.fn() }));
vi.mock('#lib/db/content/delete.js', () => ({
	deleteContent: vi.fn(async () => ({ activity: { id: 'activity' } })),
}));

test('files that KappaWiki blocked are deleted even if articles use them, and the activity says why', async () => {
	await removeBlockedFiles([
		{ hash: 'gone', reason: 'Spam' },
		{ hash: 'used', reason: 'Spam' },
	]);

	expect(deleteContent).toHaveBeenCalledExactlyOnceWith('used-id', null, {
		isForced: true,
		explanation: 'Blocked. Reason: Spam',
	});
	expect(emitActivity).toHaveBeenCalledExactlyOnceWith({ id: 'activity' });
});
