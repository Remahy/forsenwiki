import { expect, test, vi } from 'vitest';

import prisma from '#lib/prisma.server.js';
import { Y_POST_TYPES } from '#lib/constants/constants.js';
import { readMostLinkedArticles, readRelationsToYPostTitle } from './read';

vi.mock('#lib/prisma.server.js', () => ({
	default: {
		yPost: { findMany: vi.fn(async () => []) },
		yPostRelation: { groupBy: vi.fn(async () => []) },
	},
}));

test('a post linking to itself is not listed as linking here', async () => {
	await readRelationsToYPostTitle('forsen');

	expect(vi.mocked(prisma.yPost.findMany).mock.calls[0][0]?.where).toMatchObject({
		title: { not: 'forsen' },
		outRelations: { some: { toPost: { title: 'forsen' } } },
	});
});

test('links from content descriptions do not count toward the most linked articles', async () => {
	await readMostLinkedArticles();

	const article = { outRelations: { some: { isSystem: true, toPostId: Y_POST_TYPES.ARTICLE } } };

	expect(vi.mocked(prisma.yPostRelation.groupBy).mock.calls[0][0].where).toEqual({
		isSystem: false,
		fromPost: article,
		toPost: article,
	});
});
