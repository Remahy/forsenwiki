// Also run by scripts/checkUploads.js outside Vite, so imports must be relative and have extensions.
import { GetObjectCommand } from '@aws-sdk/client-s3';
import { ErrorWithCode } from '../errors/ErrorWithCode.js';
import { getType } from './limits.js';
import { LIMITS } from './limits.server.js';
import { sniffMimetype } from './sniffMimetype.server.js';
import { validateImageDimensions } from './validateImageDimensions.server.js';

/**
 * @typedef {{ contentType: string | undefined, start: Uint8Array }} StoredFile
 */

/**
 * @param {import('@aws-sdk/client-s3').S3Client} s3
 * @param {string} bucket
 * @param {string} key
 * @returns {Promise<StoredFile | null>} Null if there is no such file.
 */
export const readStoredFile = async (s3, bucket, key) => {
	try {
		// The same 16KB the browser sends along before an upload.
		const { Body, ContentType } = await s3.send(
			new GetObjectCommand({ Bucket: bucket, Key: key, Range: 'bytes=0-16383' })
		);

		if (!Body) {
			throw new Error(`Storage sent no content for ${key}.`);
		}

		return { contentType: ContentType, start: await Body.transformToByteArray() };
	} catch (err) {
		if (err instanceof Error && err.name === 'NoSuchKey') {
			return null;
		}

		throw err;
	}
};

/**
 * @param {StoredFile} file
 * @param {string | null} contentType
 * @returns {Promise<string | null>}
 */
export const getStoredFileError = async ({ contentType: storedType, start }, contentType) => {
	const realType = (await sniffMimetype(start))?.mimetype;
	const type = realType && getType(LIMITS, realType);

	if (!type) {
		return 'Unsupported file type.';
	}

	const expectedType = contentType ?? realType;

	if (realType !== expectedType) {
		return `The file is ${realType}, not ${expectedType}.`;
	}

	if (storedType !== expectedType) {
		return `The file was stored as ${storedType}, not ${expectedType}.`;
	}

	if (type === 'image') {
		try {
			await validateImageDimensions(start);
		} catch (err) {
			return err instanceof ErrorWithCode ? err.message : "Couldn't validate image dimensions.";
		}
	}

	return null;
};
