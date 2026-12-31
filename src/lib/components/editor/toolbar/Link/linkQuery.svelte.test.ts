import { beforeEach, expect, test, vi } from 'vitest';

import { getContent } from '#lib/api/content/index.js';
import { createLinkQuery } from './linkQuery.svelte.js';

vi.mock('#lib/api/content/index.js', () => ({ getContent: vi.fn() }));

const CONTENT_LINK = { url: '/content/content1', isInternal: true, internalId: 'content1' };

let resolveContent: (name: string) => void;

beforeEach(() => {
	vi.mocked(getContent).mockReset();
	vi.mocked(getContent).mockImplementation(
		() =>
			new Promise((resolve) => {
				resolveContent = (name) => resolve(Response.json({ id: 'content1', name }));
			})
	);
});

test('a content link searches for its name once it loads', async () => {
	const onfill = vi.fn();
	const query = createLinkQuery(CONTENT_LINK, onfill);
	expect(query.value).toBe('content1');
	expect(getContent).toHaveBeenCalledWith('content1');

	resolveContent('cat.jpg');
	await vi.waitFor(() => expect(query.value).toBe('cat.jpg'));
	expect(onfill).toHaveBeenCalledOnce();
});

test('the name does not replace what the user typed', async () => {
	const onfill = vi.fn();
	const query = createLinkQuery(CONTENT_LINK, onfill);
	query.value = 'forsen';

	resolveContent('cat.jpg');
	await new Promise((resolve) => setTimeout(resolve));

	expect(query.value).toBe('forsen');
	expect(onfill).not.toHaveBeenCalled();
});

test('article and external links are not looked up', () => {
	expect(createLinkQuery({ url: '/w/forsen', isInternal: true, internalId: 'post1' }).value).toBe(
		'forsen'
	);
	expect(
		createLinkQuery({ url: 'https://example.com', isInternal: false, internalId: null }).value
	).toBe('https://example.com');
	expect(getContent).not.toHaveBeenCalled();
});
