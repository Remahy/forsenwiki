import { error, json } from '@sveltejs/kit';
import { UPLOADS_OFF } from '$lib/constants/content';
import { storage } from '$lib/s3/storage.server';
import { ForbiddenError } from '$lib/errors/Forbidden';
import { getBlockedFileMessage, getBlockedFiles } from '$lib/db/blockedFile/read';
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
	if (!storage?.getLimits()) {
		return { status: 503, errors: [{ index: -1, message: UPLOADS_OFF }] };
	}

	const { check } = storage;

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
	const blockedFiles = await getBlockedFiles(hashes);

	files.forEach(({ hash }, index) => {
		const blocked = blockedFiles.find((file) => file.hash === hash);

		if (blocked) {
			errors.push({ index, message: getBlockedFileMessage(blocked) });
		}
	});

	if (errors.length) {
		return { status: 400, errors: errors };
	}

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
		/** @type {Array<FileUpload & import('$lib/s3/checkFile.server').FileInfo & { isStored: boolean, index: number, unfinished: import('$lib/db/content/claim').UnfinishedUpload | null }>} */ (
			files.flatMap((file, index) => {
				const upload = unfinished.find(({ hash }) => hash === file.hash) ?? null;
				const isFinished = !upload && found.some(({ hash }) => hash === file.hash);

				return isFinished ? [] : [{ ...file, index, unfinished: upload }];
			})
		);

	let results;
	try {
		results = await Promise.all(
			nonExistingFiles.map(async (file) => {
				const minutes = file.unfinished ? getMinutesUntilOpen(file.unfinished, userId) : 0;

				return minutes
					? {
							error: `Someone else is uploading "${file.name}". Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`,
						}
					: await check(file, isModerator);
			})
		);
	} catch (err) {
		console.error('Could not check the files of an upload.', err);

		return { status: 503, errors: [{ index: -1, message: UPLOADS_OFF }] };
	}

	results.forEach((result, at) => {
		const file = nonExistingFiles[at];

		if ('error' in result) {
			errors.push({ index: file.index, message: result.error });
		} else {
			Object.assign(file, result);
		}
	});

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
