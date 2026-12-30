import { base64ToUint8Array } from 'uint8array-extras';
import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '$env/dynamic/private';
import { ErrorWithCode } from '$lib/errors/ErrorWithCode';
import { UPLOAD_LINK_SECONDS } from '$lib/constants/content';
import { FileErrorCodes } from '$lib/constants/fileErrorCodes';
import { formatMaxBytes, getMaxBytes, getType } from './limits';
import { LIMITS } from './limits.server';
import { readStoredFile } from './storedFile.server';
import { validateImageDimensions } from './validateImageDimensions.server';

const {
	CLOUDFLARE_R2_ACCESS_KEY_ID = '',
	CLOUDFLARE_R2_BUCKET_NAME = '',
	CLOUDFLARE_R2_ENDPOINT,
	CLOUDFLARE_R2_SECRET_ACCESS_KEY = '',
} = env;

const S3 = new S3Client({
	region: 'auto',
	endpoint: CLOUDFLARE_R2_ENDPOINT,
	// Local S3 mocks only take the bucket in the path, not as a subdomain.
	forcePathStyle: !CLOUDFLARE_R2_ENDPOINT?.endsWith('.r2.cloudflarestorage.com'),
	credentials: {
		accessKeyId: CLOUDFLARE_R2_ACCESS_KEY_ID,
		secretAccessKey: CLOUDFLARE_R2_SECRET_ACCESS_KEY,
	},
	responseChecksumValidation: 'WHEN_REQUIRED',
});

/**
 * @param {FileUpload & { index: number, contentType: string }} userObj
 * @param {string} key
 * @param {{ id: string, userid: string }} metadata
 * @param {{ isModerator: boolean }} user
 * @throws {ErrorWithCode}
 */
export const getUpload = async (
	{ contentType, contentLength, hash, fileSnippet, index },
	key,
	metadata,
	{ isModerator }
) => {
	const type = getType(LIMITS, contentType);

	if (!type) {
		const error = new ErrorWithCode(`Index [${index + 1}]: Unsupported file type.`);
		error.code = FileErrorCodes.GENERIC;
		throw error;
	}

	const maxBytes = getMaxBytes(LIMITS, type, isModerator);
	if (contentLength > maxBytes) {
		const error = new ErrorWithCode(
			`Index [${index + 1}]: File size too large! Max is ${formatMaxBytes(maxBytes)}. Uploaded file size: ~${(contentLength / 1_048_576).toFixed(2)} MiB`
		);
		error.code = FileErrorCodes.TOO_LARGE;
		throw error;
	}

	if (type === 'image') {
		try {
			await validateImageDimensions(base64ToUint8Array(fileSnippet));
		} catch (err) {
			if (err instanceof ErrorWithCode) {
				err.message = `Index [${index + 1}]: ${err.message}`;
			}

			throw err;
		}
	}

	const checksum = Buffer.from(hash, 'hex').toString('base64');
	const amzHeaders = {
		'x-amz-checksum-sha256': checksum,
		...Object.fromEntries(
			Object.entries(metadata).map(([name, value]) => [`x-amz-meta-${name}`, value])
		),
	};

	const url = await getSignedUrl(
		S3,
		new PutObjectCommand({
			Bucket: CLOUDFLARE_R2_BUCKET_NAME,
			Key: key,
			ContentType: contentType,
			ContentLength: contentLength,
			ChecksumSHA256: checksum,
			Metadata: metadata,
		}),
		{
			expiresIn: UPLOAD_LINK_SECONDS,
			unhoistableHeaders: new Set(Object.keys(amzHeaders)),
			signableHeaders: new Set(['content-type']),
		}
	);

	return { url, headers: { 'content-type': contentType, ...amzHeaders } };
};

/**
 * @param {string} key The hash of the file.
 */
export const deleteByKey = (key) => {
	return S3.send(new DeleteObjectCommand({ Bucket: CLOUDFLARE_R2_BUCKET_NAME, Key: key }));
};

/**
 * @param {string} key The hash of the file.
 */
export const readByKey = (key) => readStoredFile(S3, CLOUDFLARE_R2_BUCKET_NAME, key);
