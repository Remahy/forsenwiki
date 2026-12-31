import { expect, test } from 'vitest';

import { sanitizeTitle } from '#lib/components/editor/utils/sanitizeTitle.js';
import { getContentIdFromTitle, getContentTitle, getPostPath } from './contentTitle';

test("a content's description is read on the content's page, an article on its own", () => {
	expect(getPostPath(getContentTitle('upload'))).toBe('/content/upload');
	expect(getPostPath('forsen')).toBe('/w/forsen');
});

test('only a content title has a content id', () => {
	expect(getContentIdFromTitle('content:upload')).toBe('upload');
	expect(getContentIdFromTitle('content:')).toBeNull();
	expect(getContentIdFromTitle('contentupload')).toBeNull();
});

test('sanitizing keeps the prefix of a content title, which no article title can have', () => {
	expect(sanitizeTitle('content:upload').sanitized).toBe('content:upload');
	expect(sanitizeTitle('Content: My Upload').sanitized).toBe('content:my_upload');
	expect(sanitizeTitle('Not content: forsen').sanitized).not.toContain(':');
});
