import { expect, test } from 'vitest';

import { createBucket } from './bucket.server';

test('an upload link locks the type, size, hash and metadata', async () => {
	const hash = 'a'.repeat(64);
	const { getUpload } = createBucket({
		endpoint: 'https://account.r2.cloudflarestorage.com',
		accessKeyId: 'key',
		secretAccessKey: 'secret',
		bucket: 'usercontent',
	});
	const { upload } = await getUpload(
		{
			hash,
			name: 'forsen.txt',
			mimetype: 'text/plain',
			fileSnippet: 'AA==',
			type: 'document',
			contentType: 'text/plain',
			contentLength: 1,
			metadata: { mimetype: '{}' },
		},
		{ contentId: 'content', userId: 'user', isModerator: false }
	);

	const { url, headers } = upload!;
	const signedHeaders = new URL(url).searchParams.get('X-Amz-SignedHeaders');

	expect(signedHeaders?.split(';')).toEqual([
		'content-length',
		'content-type',
		'host',
		'x-amz-checksum-sha256',
		'x-amz-meta-id',
		'x-amz-meta-mimetype',
	]);
	expect(headers).toEqual({
		'content-type': 'text/plain',
		'x-amz-checksum-sha256': Buffer.from(hash, 'hex').toString('base64'),
		'x-amz-meta-id': 'content',
		'x-amz-meta-mimetype': '{}',
	});
});
