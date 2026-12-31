import { afterEach, expect, test, vi } from 'vitest';
import { mount, unmount } from 'svelte';

import { UPLOADS_OFF } from '#lib/constants/content.js';
import { getPageLimits } from '#lib/s3/pageLimits.js';
import { LIMITS } from '#lib/s3/limits.server.js';
import UploadContent from './UploadContent.svelte';

vi.mock('#lib/s3/pageLimits.js', () => ({ getPageLimits: vi.fn() }));

let component: object;

const render = (limits: typeof LIMITS | null) => {
	vi.mocked(getPageLimits).mockReturnValue(limits);
	component = mount(UploadContent, { target: document.body });

	return {
		lines: [...document.querySelectorAll('li')].map((line) =>
			line.textContent.replace(/\s+/g, ' ').trim()
		),
		input: document.querySelector('input'),
	};
};

afterEach(() => unmount(component));

test('the form lists the limits', () => {
	const { lines, input } = render({
		...LIMITS,
		image: {
			types: ['image/png', 'image/avif'],
			maxBytes: 3 * 1024 ** 2,
			maxWidth: 20,
			maxHeight: 10,
		},
	});

	expect(lines).toContain(
		'Image File size 3 MiB. Max dimensions 20x10. Supported types: png, avif'
	);
	expect(input?.accept).toMatch(/^image\/png, image\/avif, audio\//);
});

test('the form is replaced while uploads are off', () => {
	const { input } = render(null);

	expect(input).toBeNull();
	expect(document.body.textContent).toContain(UPLOADS_OFF);
});
