import { beforeEach, expect, test, vi } from 'vitest';

import { getContentByHash } from '#lib/api/content/index.js';
import { getPageLimits } from '#lib/s3/pageLimits.js';
import { LIMITS } from '#lib/s3/limits.server.js';
import { handleNewFile } from './handleNewFile';

vi.mock('#lib/api/content/index.js', () => ({ getContentByHash: vi.fn() }));
vi.mock('#lib/s3/pageLimits.js', () => ({ getPageLimits: vi.fn() }));
vi.mock('#lib/utils/sha256.js', () => ({ calculateChecksumSha256: async () => 'hash' }));

const file = (type: string) => new File(['x'], 'forsen', { type });

beforeEach(() => {
	vi.mocked(getPageLimits).mockReturnValue(LIMITS);
	vi.mocked(getContentByHash).mockResolvedValue(new Response(null, { status: 404 }));
});

test('a file the wiki has is used instead of the new one', async () => {
	vi.mocked(getContentByHash).mockResolvedValue(Response.json({ name: 'forsenE' }));

	const result = await handleNewFile(file('image/png'));

	expect(result).toMatchObject({ linkType: 'internal', name: 'forsenE', hash: 'hash' });
	expect(result.file).toBeUndefined();
});

test('files over the limits are refused', async () => {
	await expect(handleNewFile(file('image/avif'))).rejects.toThrow('Unsupported file type.');
	expect(getContentByHash).not.toHaveBeenCalled();
});

test('a draft takes files while offline, and while the limits are unknown', async () => {
	vi.mocked(getPageLimits).mockReturnValue(null);
	vi.mocked(getContentByHash).mockRejectedValue(new TypeError('Failed to fetch'));

	expect(await handleNewFile(file('image/avif'))).toMatchObject({
		linkType: 'external',
		hash: 'hash',
		file: expect.any(File),
	});
});
