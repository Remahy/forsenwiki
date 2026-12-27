import { error, json } from '@sveltejs/kit';
import prisma from '$lib/prisma.server';
import { ForbiddenError } from '$lib/errors/Forbidden.js';
import { _validateContent } from './validate/+server';
import { getPresignedURL } from '$lib/s3/index.server';
import { claimUpload } from '$lib/db/content/claim';
import { createContent } from '$lib/db/content/create';
import { createUploadLinks } from '$lib/db/uploadLink/create';
import { UPLOAD_LIMIT } from '$lib/constants/content';
import { checkUpload } from '$lib/s3/checkUpload.server';
import { ErrorWithCode } from '$lib/errors/ErrorWithCode';
import { CLOUDFLARE_R2_SECRET_ACCESS_KEY } from '$env/static/private';
import { FileErrorCodes } from '$lib/constants/fileErrorCodes';
import { sanitizeTitle } from '$lib/components/editor/utils/sanitizeTitle';

export async function POST({ request, locals }) {
	const { isBlocked, isModerator, auth } = locals;

	if (isBlocked) {
		return ForbiddenError();
	}

	const session = await auth();
	if (!session?.user?.id || !session?.user?.name) {
		return ForbiddenError();
	}

	// Rows made without storage would never get a file.
	if (!CLOUDFLARE_R2_SECRET_ACCESS_KEY) {
		return error(503, 'File uploads are not set up on this server.');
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

	if (errors?.length || status !== 200) {
		return error(status, JSON.stringify(errors));
	}

	if (!files?.length) {
		return json([]);
	}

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

		/**
		 * @type {{ userid: string, name: string, mimetype: string, dimensions?: string }}
		 */
		const metadata = {
			userid: authorId,
			name: sanitizeTitle(file.name).sanitized,
			mimetype: JSON.stringify(file.mimetypeMetadata),
		};

		if (file.dimensionsMetadata) {
			metadata.dimensions = JSON.stringify(file.dimensionsMetadata);
		}

		readyFiles.push({ ...file, authorId, metadata });
	}

	/**
	 * Without a URL the file is already in storage, and only has to be reported as uploaded.
	 * @type {Array<{ url: string | null, index: number, contentType: string, name: string, metadata: any }>}
	 */
	let presignedUrls = [];

	try {
		const checks = await Promise.all(
			readyFiles.map(({ unfinished }) => (unfinished ? checkUpload(unfinished) : null))
		);

		await prisma.$transaction(async (tx) => {
			await createUploadLinks(tx, {
				userId: authorId,
				isModerator,
				files: readyFiles.filter((_file, index) => checks[index]?.type !== 'ok'),
			});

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

				if (isStored) {
					presignedUrls.push({
						index: f.index,
						url: null,
						contentType: content.contentType ?? f.contentType,
						metadata: { id: content.id },
						name: f.name,
					});
					continue;
				}

				const { presignedUrl, metadata: finalMetadata } = await getPresignedURL(
					f,
					f.hash,
					{ ...f.metadata, id: content.id },
					{ isModerator }
				);

				presignedUrls.push({
					index: f.index,
					url: presignedUrl,
					contentType: f.contentType,
					metadata: finalMetadata,
					name: f.name,
				});
			}
		});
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

	return json(presignedUrls);
}
