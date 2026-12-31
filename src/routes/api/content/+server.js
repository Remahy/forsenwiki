import { error } from '@sveltejs/kit';
import prisma from '#lib/prisma.server.js';
import { ForbiddenError } from '#lib/errors/Forbidden.js';
import { _validateContent } from './validate/+server';
import { storage } from '#lib/s3/storage.server.js';
import { claimUpload } from '#lib/db/content/claim.js';
import { createContent } from '#lib/db/content/create.js';
import { markAsNSFW } from '#lib/db/content/description.js';
import { createUploadLinks } from '#lib/db/uploadLink/create.js';
import { UPLOAD_LIMIT } from '#lib/constants/content.js';
import { checkUpload } from '#lib/s3/checkUpload.server.js';
import { ErrorWithCode } from '#lib/errors/ErrorWithCode.js';
import { FileErrorCodes } from '#lib/constants/fileErrorCodes.js';
import { sanitizeTitle } from '#lib/components/editor/utils/sanitizeTitle.js';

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

	if (errors?.length || status !== 200 || !storage) {
		return error(status, JSON.stringify(errors));
	}

	if (!files?.length) {
		return Response.json([]);
	}

	const { getUpload } = storage;
	const authorId = session.user.id;
	let readyFiles = [];

	for (let index = 0; index < files.length; index++) {
		const file = files[index];

		if (file.name.length > 80) {
			const err = new ErrorWithCode(
				`Index [${index + 1}]: File name cannot be over 80 characters long.`
			);
			err.code = FileErrorCodes.GENERIC;
			return error(500, err.message);
		}

		const metadata = {
			userid: authorId,
			name: sanitizeTitle(file.name).sanitized,
			...file.metadata,
		};

		readyFiles.push({ ...file, authorId, metadata });
	}

	/** @type {import('#lib/s3/uploadContentHandlers.js').UploadEntry[]} */
	let entries;

	try {
		const checks = await Promise.all(
			readyFiles.map(({ unfinished }) => (unfinished ? checkUpload(unfinished) : null))
		);

		const rows = await prisma.$transaction(async (tx) => {
			await createUploadLinks(tx, {
				userId: authorId,
				isModerator,
				files: readyFiles
					.filter((_file, index) => checks[index]?.type !== 'ok')
					.map(({ hash, contentLength, isStored }) => ({
						hash,
						contentLength: isStored ? 0 : contentLength,
					})),
			});

			const saved = [];

			for (let index = 0; index < readyFiles.length; index++) {
				const f = readyFiles[index];
				const { unfinished } = f;
				const check = checks[index]?.type;
				const isStored = check === 'ok';

				// A refused upload is deleted, so it starts over like a new file.
				const content =
					unfinished && check !== 'refused'
						? await claimUpload(tx, unfinished, f, isStored)
						: await createContent(f, tx);

				saved.push({ file: f, content, isStored });
			}

			return saved;
		});

		// If this fails, the uploader can take over the rows by trying again.
		entries = await Promise.all(
			rows.map(async ({ file, content, isStored }) => {
				const { upload, isNSFW } = isStored
					? { upload: null, isNSFW: false }
					: await getUpload(file, { contentId: content.id, userId: authorId, isModerator });

				if (isNSFW) {
					await markAsNSFW([content.id]);
				}

				return {
					index: file.index,
					id: content.id,
					name: file.name,
					contentType: content.contentType ?? file.contentType,
					upload,
				};
			})
		);
	} catch (err) {
		if (err instanceof ErrorWithCode && err.code === UPLOAD_LIMIT) {
			return error(429, JSON.stringify([{ index: -1, message: err.message }]));
		}

		if (err instanceof ErrorWithCode) {
			return error(500, err.message);
		}

		console.error(err);
		return error(500, 'Something went wrong generating upload URLs');
	}

	return Response.json(entries);
}
