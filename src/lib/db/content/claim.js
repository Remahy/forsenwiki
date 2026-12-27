import { addSeconds, differenceInSeconds } from 'date-fns';

import { UPLOAD_LINK_SECONDS } from '$lib/constants/content';
import { ErrorWithCode } from '$lib/errors/ErrorWithCode';
import { UNCONFIRMED_UPLOAD } from './unconfirmed';

/**
 * @typedef {Pick<Prisma.Content, 'id' | 'hash' | 'authorId' | 'contentType' | 'metadata' | 'createdTimestamp'>} UnfinishedUpload
 */

/**
 * @param {Pick<UnfinishedUpload, 'authorId' | 'createdTimestamp'>} upload
 * @param {string} userId
 * @param {Date} [now]
 */
export const getMinutesUntilOpen = ({ authorId, createdTimestamp }, userId, now = new Date()) => {
	if (authorId === userId) {
		return 0;
	}

	const seconds = differenceInSeconds(addSeconds(createdTimestamp, UPLOAD_LINK_SECONDS), now);

	return Math.max(0, Math.ceil(seconds / 60));
};

/**
 * @param {Prisma.Prisma.TransactionClient} tx
 * @param {UnfinishedUpload} upload
 * @param {{ name: string, authorId: string, type: string, contentType: string, contentLength: number, metadata: Prisma.Prisma.InputJsonObject }} file
 * @param {boolean} isStored What is known about a stored file stays, only its uploader and name change.
 */
export const claimUpload = async (tx, upload, file, isStored) => {
	const { name, authorId, type, contentType, contentLength, metadata } = file;

	const [content] = await tx.content.updateManyAndReturn({
		// Unchanged since it was read, or someone else was faster.
		where: {
			...UNCONFIRMED_UPLOAD,
			id: upload.id,
			authorId: upload.authorId,
			createdTimestamp: upload.createdTimestamp,
		},
		data: {
			name,
			authorId,
			createdTimestamp: new Date(),
			...(isStored
				? {
						metadata: {
							.../** @type {Prisma.Prisma.InputJsonObject} */ (upload.metadata),
							userid: authorId,
							name: metadata.name,
						},
					}
				: { type, contentType, contentLength, metadata }),
		},
		select: { id: true, contentType: true },
	});

	if (!content) {
		throw new ErrorWithCode(`"${name}" was just uploaded or changed. Try again.`);
	}

	return content;
};
