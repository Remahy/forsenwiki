import { expect, test, vi } from 'vitest';

import prisma from '$lib/prisma.server';
import { readRelationsToYPostTitle } from './read';

vi.mock('$lib/prisma.server', () => ({ default: { yPost: { findMany: vi.fn(async () => []) } } }));

test('a post linking to itself is not listed as linking here', async () => {
	await readRelationsToYPostTitle('forsen');

	expect(vi.mocked(prisma.yPost.findMany).mock.calls[0][0]?.where).toMatchObject({
		title: { not: 'forsen' },
		outRelations: { some: { toPost: { title: 'forsen' } } },
	});
});
