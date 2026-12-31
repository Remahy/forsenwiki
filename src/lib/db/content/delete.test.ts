import { beforeEach, expect, test, vi } from 'vitest';

import { Prisma } from '../../../generated/prisma/client';

import { CONTENT_IN_USE, CONTENT_PROTECTED } from '#lib/constants/content.js';
import { WIKI_LINK_HASH } from '#lib/constants/content.server.js';
import { deleteContent } from './delete';

const content = {
	id: 'content',
	hash: 'hash',
	name: 'forsen.png',
	type: 'image',
	contentType: 'image/png',
	contentLength: 1234n,
	metadata: { userid: 'uploader' },
};

const state = vi.hoisted(() => ({
	/** An article started using it during the delete, the database refuses. */
	usedMeanwhile: false,
	hash: 'hash',
	usages: 0,
	usageWhere: null as unknown,
	links: 0,
	linkWhere: null as unknown,
	recorded: 0,
	snapshots: [] as unknown[],
	activities: [] as Record<string, unknown>[],
	deleted: [] as string[],
}));

vi.mock('#lib/prisma.server.js', () => {
	const tx = {
		yPostContent: {
			count: async ({ where }: { where: unknown }) => {
				state.usageWhere = where;

				return state.usages;
			},
			deleteMany: async () => {
				state.usages = 0;
			},
		},
		yPostRelation: {
			count: async ({ where }: { where: unknown }) => {
				state.linkWhere = where;

				return state.links;
			},
		},
		content: {
			findUniqueOrThrow: async () => ({ ...content, hash: state.hash }),
			delete: async ({ where }: { where: { id: string } }) => {
				if (state.usedMeanwhile) {
					throw new Prisma.PrismaClientKnownRequestError('Foreign key constraint violated', {
						code: 'P2003',
						clientVersion: 'test',
					});
				}

				state.deleted.push(where.id);
			},
		},
		activity: {
			updateMany: async ({ data }: { data: { contentSnapshot: unknown } }) => {
				if (state.recorded) {
					state.snapshots.push(data.contentSnapshot);
				}

				return { count: state.recorded };
			},
			create: async ({ data }: { data: Record<string, unknown> }) => {
				state.activities.push(data);

				return { id: 'delete-activity' };
			},
		},
	};

	return { default: { $transaction: (run: (client: typeof tx) => unknown) => run(tx) } };
});

vi.mock('./description', () => ({
	deleteContentDescription: vi.fn(async () => {
		if (state.usedMeanwhile) {
			return;
		}

		state.deleted.push('description');
	}),
}));

beforeEach(() => {
	state.usedMeanwhile = false;
	state.usageWhere = null;
	state.hash = 'hash';
	state.usages = 0;
	state.links = 0;
	state.linkWhere = null;
	state.recorded = 0;
	state.snapshots.length = 0;
	state.activities.length = 0;
	state.deleted.length = 0;
});

test('deleting recorded content keeps what it was on its activities and records who deleted it', async () => {
	state.recorded = 1;

	const { activity } = await deleteContent('content', 'moderator');

	const snapshot = { ...content, contentLength: 1234 };

	expect(state.snapshots).toEqual([snapshot]);
	expect(state.activities).toEqual([
		{
			type: 'CONTENT_DELETE',
			userId: 'moderator',
			contentSnapshot: snapshot,
			children: { create: [] },
		},
	]);
	expect(activity).toEqual({ id: 'delete-activity' });
	expect(state.deleted).toEqual(['description', 'content']);
});

test('content no activity points to is deleted without one', async () => {
	const { activity } = await deleteContent('content', 'uploader');

	expect(activity).toBeNull();
	expect(state.activities).toEqual([]);
	expect(state.deleted).toEqual(['description', 'content']);
});

test('its own description showing it is not a use', async () => {
	await deleteContent('content', 'uploader');

	expect(state.usageWhere).toEqual({ contentId: 'content', postId: { not: 'content' } });
});

test('content an article uses is not deleted', async () => {
	state.usages = 2;

	await expect(deleteContent('content', 'moderator')).rejects.toMatchObject({
		code: CONTENT_IN_USE,
	});
	expect(state.activities).toEqual([]);
	expect(state.deleted).toEqual([]);
});

test('content a page links to is not deleted, so the link does not die', async () => {
	state.links = 3;

	await expect(deleteContent('content', 'moderator')).rejects.toMatchObject({
		code: CONTENT_IN_USE,
		message: expect.stringContaining('linked from 3 pages'),
	});
	expect(state.linkWhere).toEqual({
		toPostId: 'content',
		isSystem: false,
		fromPostId: { not: 'content' },
	});
	expect(state.activities).toEqual([]);
	expect(state.deleted).toEqual([]);
});

test('the link to the wiki is never deleted', async () => {
	state.hash = WIKI_LINK_HASH;

	await expect(deleteContent('content', 'moderator')).rejects.toMatchObject({
		code: CONTENT_PROTECTED,
	});
	expect(state.activities).toEqual([]);
	expect(state.deleted).toEqual([]);
});

test('content an article started using during the delete is refused as in use', async () => {
	state.usedMeanwhile = true;

	await expect(deleteContent('content', 'moderator')).rejects.toMatchObject({
		code: CONTENT_IN_USE,
		message: expect.stringContaining('used in an article'),
	});
	expect(state.deleted).toEqual([]);
});

test('content in use is only deleted when forced', async () => {
	state.usages = 2;
	state.links = 1;

	await expect(deleteContent('content', 'moderator')).rejects.toMatchObject({
		code: CONTENT_IN_USE,
	});
	expect(state.deleted).toEqual([]);

	await deleteContent('content', 'moderator', { isForced: true });
	expect(state.deleted).toEqual(['description', 'content']);
});
