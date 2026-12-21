import { expect, test } from 'vitest';

import { getExternalUrl } from './externalUrl';

test('full http and https URLs are external links', () => {
	expect(getExternalUrl('https://forsen.tv/clips?id=1')).toBe('https://forsen.tv/clips?id=1');
	expect(getExternalUrl('http://example.com')).toBe('http://example.com');
});

test('names and bare domains are searched, not linked', () => {
	expect(getExternalUrl('cat.jpg')).toBeNull();
	expect(getExternalUrl('forsen.tv')).toBeNull();
	expect(getExternalUrl('www.forsen.tv')).toBeNull();
	expect(getExternalUrl('forsen')).toBeNull();
});

test('other schemes and incomplete URLs are not links', () => {
	expect(getExternalUrl('javascript:alert(1)')).toBeNull();
	expect(getExternalUrl('ftp://example.com')).toBeNull();
	expect(getExternalUrl('https://')).toBeNull();
	expect(getExternalUrl('https://forsen')).toBeNull();
});
