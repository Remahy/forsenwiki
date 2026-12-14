import { expect, test } from 'vitest';

import { getPostType, getPostView } from './postTypes';

test("a post's type is its system type, disclaimer tags aside", () => {
	expect(
		getPostType([
			{ isSystem: true, toPostId: 'nsfw' },
			{ isSystem: true, toPostId: 'content' },
		])
	).toBe('content');
	expect(getPostType([{ isSystem: false, toPostId: 'content' }])).toBe('article');
});

test('a post without a system type is an article', () => {
	expect(getPostType([])).toBe('article');
});

test('a description is labelled as content in lists, an article by its title', () => {
	expect(getPostView('content:upload').getLabel('forsen.png')).toBe('Content: forsen.png');
	expect(getPostView('forsen').getLabel('Forsen')).toBe('Forsen');
});
