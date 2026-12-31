import { beforeEach, expect, test, vi } from 'vitest';

import { load } from './+page.server';

const state = vi.hoisted(() => ({
	description: null as null | { id: string; outRelations: Array<{ toPostId: string }> },
}));

vi.mock('#lib/prisma.server.js', () => ({
	default: {
		content: {
			findUnique: async () => ({
				id: 'upload',
				hash: 'hash',
				usedIn: [],
				description: state.description,
			}),
		},
	},
}));
vi.mock('#lib/constants/content.server.js', () => ({ WIKI_LINK_HASH: 'link:wiki' }));
vi.mock('#lib/db/post/read.js', () => ({ readRelationsToYPostTitle: vi.fn(async () => []) }));
vi.mock('../../api/post/read/[title]/+server', () => ({
	_getYPostHTML: vi.fn(async () => ({ html: '<p>described</p>', text: 'described' })),
}));

const loadPage = (id = 'upload') =>
	load({
		params: { id },
		url: new URL(`http://localhost/content/${id}`),
	} as never) as Promise<Record<string, unknown>>;

beforeEach(() => {
	state.description = null;
});

test("the disclaimer tags of a content's description apply to the content", async () => {
	state.description = { id: 'upload', outRelations: [{ toPostId: 'nsfw' }] };

	await expect(loadPage()).resolves.toMatchObject({
		descriptionHTML: '<p>described</p>',
		disclaimerTags: ['nsfw'],
	});
});

test('content without a description has no disclaimer tags', async () => {
	await expect(loadPage()).resolves.toMatchObject({ descriptionHTML: null, disclaimerTags: [] });
});

test("a content's description text is its summary for search engines", async () => {
	state.description = { id: 'upload', outRelations: [] };

	await expect(loadPage()).resolves.toMatchObject({ descriptionText: 'described' });
});

test('content without a description has no summary of its own', async () => {
	await expect(loadPage()).resolves.toMatchObject({ descriptionText: null });
});

test("a file's hash leads to its page", async () => {
	await expect(loadPage('a'.repeat(64))).rejects.toMatchObject({
		status: 302,
		location: '/content/upload',
	});
});
