import { error, json } from '@sveltejs/kit';
import { base64ToUint8Array } from 'uint8array-extras';
import { formatMaxBytes, getMaxBytes, getType } from '$lib/s3/limits';
import { LIMITS } from '$lib/s3/limits.server';
import { sniffMimetype } from '$lib/s3/sniffMimetype.server';
import { validateImageDimensions } from '$lib/s3/validateImageDimensions.server.js';
import { ForbiddenError } from '$lib/errors/Forbidden';
import { ErrorWithCode } from '$lib/errors/ErrorWithCode';
import { getMinutesUntilOpen } from '$lib/db/content/claim';
import { UNCONFIRMED_UPLOAD } from '$lib/db/content/unconfirmed';
import prisma from '$lib/prisma.server';
import { isUploadHash } from '$lib/utils/sha256';

/**
 * @param {Array<FileUpload>} files
 * @param {boolean} isModerator
 * @param {string} userId
 */
export const _validateContent = async (files, isModerator, userId) => {
	if (!(files instanceof Array)) {
		return {
			status: 400,
			errors: [
				{
					index: -1,
					message:
						'Body must be an array with object: { mimetype: string, contentLength: number, hash: string, fileSnippet: string }',
				},
			],
		};
	}

	/** @type {Array<{ index: number, message: string }>} */
	const errors = [];

	// Quick body array validation.
	for (let index = 0; index < files.length; index++) {
		const file = files[index];

		if (!file.contentLength || !file.fileSnippet || !file.mimetype || !file.hash) {
			errors.push({
				index,
				message: `Index [${index + 1}] must be object: { mimetype: string, contentLength: number, hash: string, fileSnippet: string }`,
			});
			continue;
		}

		if (!Number.isInteger(file.contentLength) || file.contentLength < 1) {
			errors.push({
				index,
				message: `Index [${index + 1}]: contentLength must be a whole number.`,
			});
		}

		if (!isUploadHash(file.hash)) {
			errors.push({
				index,
				message: `Index [${index + 1}]: hash must be the file's SHA-256 in lowercase hex.`,
			});
		}
	}

	if (errors.length) {
		return { status: 400, errors: errors };
	}

	const hashes = files.map(({ hash }) => hash);
	const [found, unfinished] = await Promise.all([
		prisma.content.findMany({ where: { hash: { in: hashes } }, select: { hash: true } }),
		prisma.content.findMany({
			where: { ...UNCONFIRMED_UPLOAD, hash: { in: hashes } },
			select: {
				id: true,
				hash: true,
				authorId: true,
				contentType: true,
				metadata: true,
				createdTimestamp: true,
			},
		}),
	]);

	const nonExistingFiles =
		/** @type {Array<FileUpload & { index: number, contentType: string, type: string, mimetypeMetadata: { source: string, metadata: any }, dimensionsMetadata: import('image-size/types/interface').ISizeCalculationResult, unfinished: import('$lib/db/content/claim').UnfinishedUpload | null }>} */ (
			files.flatMap((file, index) => {
				const upload = unfinished.find(({ hash }) => hash === file.hash) ?? null;
				const isFinished = !upload && found.some(({ hash }) => hash === file.hash);

				return isFinished ? [] : [{ ...file, index, unfinished: upload }];
			})
		);

	// Before we generate presigned URLs in vain, let's quickly verify that they pass the validations.
	for (let index = 0; index < nonExistingFiles.length; index++) {
		const file = nonExistingFiles[index];

		const minutes = file.unfinished ? getMinutesUntilOpen(file.unfinished, userId) : 0;
		if (minutes) {
			errors.push({
				index: file.index,
				message: `Someone else is uploading "${file.name}". Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`,
			});
			continue;
		}

		const fileSnippet = base64ToUint8Array(file.fileSnippet);
		const contentType = await sniffMimetype(fileSnippet);

		if (!contentType) {
			errors.push({
				index: file.index,
				message: 'Could not figure out file type.',
			});
			continue;
		}

		const type = getType(LIMITS, contentType.mimetype);

		if (!type) {
			errors.push({
				index: file.index,
				message: 'Unsupported file type.',
			});
			continue;
		}

		const maxBytes = getMaxBytes(LIMITS, type, isModerator);
		if (file.contentLength > maxBytes) {
			errors.push({
				index: file.index,
				message: `File size too large! Max is ${formatMaxBytes(maxBytes)}. Uploaded file size: ~${(file.contentLength / 1_048_576).toFixed(2)} MiB`,
			});
			continue;
		}

		if (type === 'image') {
			try {
				const dimensions = await validateImageDimensions(fileSnippet);

				file.dimensionsMetadata = dimensions;
			} catch (err) {
				if (err instanceof ErrorWithCode) {
					errors.push({
						index: file.index,
						message: err.message,
					});
				}
				continue;
			}
		}

		file.contentType = contentType.mimetype;
		file.type = type;
		file.mimetypeMetadata = { source: contentType.source, metadata: contentType.metadata };
	}

	if (errors.length) {
		return { status: 400, errors: errors };
	}

	return { status: 200, errors: [], files: nonExistingFiles };
};

export async function POST({ request, locals }) {
	const { isBlocked, isModerator, auth } = locals;

	if (isBlocked) {
		return ForbiddenError();
	}

	const session = await auth();
	if (!session?.user?.id || !session?.user?.name) {
		return ForbiddenError();
	}

	/**
	 * @type {Array<FileUpload>}
	 */
	const nonValidatedFiles = await request.json();

	const { status, errors, files } = await _validateContent(
		nonValidatedFiles,
		isModerator,
		session.user.id
	);

	if (errors.length || status !== 200 || !files?.length) {
		return error(status, JSON.stringify(errors));
	}

	return json(files.length);
}
