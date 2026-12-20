import { expect, test } from 'vitest';

import {
	getLinkQuery,
	getLinkTarget,
	getResultTarget,
	getSection,
	getTargetUrl,
} from './linkTarget';

test('an article link searches for its title and keeps its section', () => {
	const link = { url: '/w/forsen_(emote)#history', isInternal: true, internalId: 'post1' };

	expect(getLinkQuery(link)).toBe('forsen (emote)');
	expect(getSection(link.url)).toBe('history');
	expect(getLinkTarget(link)).toMatchObject({
		url: '/w/forsen_(emote)',
		internalId: 'post1',
		title: 'forsen_(emote)',
	});
});

test('a content link searches for its id and reads its description', () => {
	const link = { url: '/content/content1', isInternal: true, internalId: 'content1' };

	expect(getLinkQuery(link)).toBe('content1');
	expect(getLinkTarget(link)).toMatchObject({ title: 'content:content1' });
});

test('an external link searches for its URL and has no sections', () => {
	const link = { url: 'https://example.com/a#b', isInternal: false, internalId: null };

	expect(getLinkQuery(link)).toBe(link.url);
	expect(getLinkTarget(link)).toMatchObject({ url: link.url, isInternal: false, title: null });
	expect(getTargetUrl(getLinkTarget(link)!, 'other')).toBe(link.url);
});

test('a picked section is added to an internal link', () => {
	const target = getResultTarget({
		id: 'post1',
		title: 'forsen',
		rawTitle: 'Forsen',
		createdTimestamp: '',
	});

	expect(getTargetUrl(target, '')).toBe('/w/forsen');
	expect(getTargetUrl(target, 'quotes')).toBe('/w/forsen#quotes');
});
