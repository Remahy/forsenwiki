import { expect, test, vi } from 'vitest';

import { getUpload } from './index.server';

vi.mock('$env/dynamic/private', () => ({
	env: {
		CLOUDFLARE_R2_ACCESS_KEY_ID: 'key',
		CLOUDFLARE_R2_SECRET_ACCESS_KEY: 'secret',
		CLOUDFLARE_R2_ENDPOINT: 'https://account.r2.cloudflarestorage.com',
		CLOUDFLARE_R2_BUCKET_NAME: 'usercontent',
	},
}));

test('an upload link locks the type, size, hash and metadata', async () => {
	const hash = 'a'.repeat(64);
	const { url, headers } = await getUpload(
		{
			name: 'forsen.txt',
			mimetype: 'text/plain',
			contentType: 'text/plain',
			contentLength: 1,
			fileSnippet: 'AA==',
			hash,
			index: 0,
		},
		hash,
		{ id: 'content', userid: 'user' },
		{ isModerator: false }
	);

	const signedHeaders = new URL(url).searchParams.get('X-Amz-SignedHeaders');

	expect(signedHeaders?.split(';')).toEqual([
		'content-length',
		'content-type',
		'host',
		'x-amz-checksum-sha256',
		'x-amz-meta-id',
		'x-amz-meta-userid',
	]);
	expect(headers).toEqual({
		'content-type': 'text/plain',
		'x-amz-checksum-sha256': Buffer.from(hash, 'hex').toString('base64'),
		'x-amz-meta-id': 'content',
		'x-amz-meta-userid': 'user',
	});
});
