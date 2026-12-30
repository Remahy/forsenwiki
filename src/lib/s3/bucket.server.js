// Also run by scripts/checkUploads.js outside Vite, so imports must be relative and have extensions.
import {
	DeleteObjectCommand,
	GetObjectCommand,
	PutObjectCommand,
	S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { base64ToUint8Array } from 'uint8array-extras';
import { UPLOAD_LINK_SECONDS } from '../constants/content.js';
import { getFileInfo, getStoredFileError } from './checkFile.server.js';
import { formatMaxBytes, getMaxBytes } from './limits.js';
import { LIMITS } from './limits.server.js';

/**
 * @param {{ endpoint: string, accessKeyId: string, secretAccessKey: string, bucket: string }} settings
 * @returns {Omit<import('./storage.server').FileStorage, 'clearCache'>}
 */
export const createBucket = ({ endpoint, bucket, ...credentials }) => {
	const s3 = new S3Client({
		region: 'auto',
		endpoint,
		// Local S3 mocks only take the bucket in the path, not as a subdomain.
		forcePathStyle: !endpoint.endsWith('.r2.cloudflarestorage.com'),
		credentials,
		responseChecksumValidation: 'WHEN_REQUIRED',
	});

	/** @param {string} hash */
	const read = async (hash) => {
		try {
			// The same 16KB the browser sends along before an upload.
			const { Body, ContentType } = await s3.send(
				new GetObjectCommand({ Bucket: bucket, Key: hash, Range: 'bytes=0-16383' })
			);

			if (!Body) {
				throw new Error(`Storage sent no content for ${hash}.`);
			}

			return { contentType: ContentType, start: await Body.transformToByteArray() };
		} catch (err) {
			if (err instanceof Error && err.name === 'NoSuchKey') {
				return null;
			}

			throw err;
		}
	};

	return {
		getLimits: () => LIMITS,

		check: async ({ fileSnippet, contentLength }, isModerator) => {
			const info = await getFileInfo(base64ToUint8Array(fileSnippet));

			if ('error' in info) {
				return info;
			}

			const maxBytes = getMaxBytes(LIMITS, info.type, isModerator);

			if (contentLength > maxBytes) {
				return {
					error: `File size too large! Max is ${formatMaxBytes(maxBytes)}. Uploaded file size: ~${(contentLength / 1_048_576).toFixed(2)} MiB`,
				};
			}

			return { ...info, isStored: false };
		},

		getUpload: async ({ hash, contentType, contentLength, ...file }, { contentId }) => {
			const metadata = { ...file.metadata, id: contentId };
			const checksum = Buffer.from(hash, 'hex').toString('base64');
			const amzHeaders = {
				'x-amz-checksum-sha256': checksum,
				...Object.fromEntries(
					Object.entries(metadata).map(([name, value]) => [`x-amz-meta-${name}`, value])
				),
			};

			const url = await getSignedUrl(
				s3,
				new PutObjectCommand({
					Bucket: bucket,
					Key: hash,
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

			return {
				upload: { url, headers: { 'content-type': contentType, ...amzHeaders } },
				isNSFW: false,
			};
		},

		confirm: async ({ hash, contentType }) => {
			const file = await read(hash);

			if (!file) {
				return { type: 'missing' };
			}

			const message = await getStoredFileError(file, contentType);

			return message ? { type: 'refused', message } : { type: 'ok' };
		},

		add: async () => null,

		search: null,

		saveList: null,

		delete: async (hash) => {
			await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: hash }));
		},
	};
};
