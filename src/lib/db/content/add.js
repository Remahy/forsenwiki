import { randomUUID } from 'node:crypto';
import { error } from '@sveltejs/kit';

import prisma from '#lib/prisma.server.js';
import { UPLOAD_LIMIT } from '#lib/constants/content.js';
import { ErrorWithCode } from '#lib/errors/ErrorWithCode.js';
import { storage } from '#lib/s3/storage.server.js';
import { getBlockedFiles } from '#lib/db/blockedFile/read.js';
import { createUploadLinks } from '#lib/db/uploadLink/create.js';
import { sanitizeTitle } from '#lib/components/editor/utils/sanitizeTitle.js';
import { markAsNSFW } from './description';

/**
 * @typedef {import('#lib/s3/storage.server.js').OtherWikiFile & { id: string, hash: string }} AddedFile
 */

/**
 * @param {string[]} hashes
 * @param {string} userId
 * @returns {Promise<AddedFile[]>} Those that this wiki doesn't have, but another wiki does.
 */
export const getAddedFiles = async (hashes, userId) => {
	if (!storage || !hashes.length) {
		return [];
	}

	const { add } = storage;
	const [found, blocked] = await Promise.all([
		prisma.content.findMany({ where: { hash: { in: hashes } }, select: { hash: true } }),
		getBlockedFiles(hashes),
	]);
	const skipped = new Set([...found, ...blocked].map(({ hash }) => hash));
	const unknown = hashes.filter((hash) => !skipped.has(hash));

	const files = await Promise.all(
		unknown.map(async (hash) => {
			const id = randomUUID();

			try {
				const file = await add({ hash, contentId: id, userId });

				return file && { ...file, id, hash };
			} catch (err) {
				// The article can still be saved. The next save tries again.
				console.warn(`Could not add the file ${hash}.`, err);

				return null;
			}
		})
	);

	return files.filter((file) => file !== null);
};

/**
 * @param {Prisma.Prisma.TransactionClient} tx
 * @param {{ files: AddedFile[], userId: string, isModerator: boolean }} arg1
 */
export const createAddedContents = async (tx, { files, userId, isModerator }) => {
	if (!files.length) {
		return;
	}

	try {
		await createUploadLinks(tx, {
			userId,
			isModerator,
			files: files.map(({ hash }) => ({ hash, contentLength: 0 })),
		});
	} catch (err) {
		if (err instanceof ErrorWithCode && err.code === UPLOAD_LIMIT) {
			error(429, `Files from other wikis count as uploads. ${err.message}`);
		}

		throw err;
	}

	const created = await tx.content.createManyAndReturn({
		data: files.map(({ id, hash, name, type, contentType, contentLength, metadata }) => ({
			id,
			hash,
			name,
			type,
			contentType,
			contentLength,
			metadata: { userid: userId, name: sanitizeTitle(name).sanitized, ...metadata },
			authorId: userId,
		})),
		// Someone else may have just added it.
		skipDuplicates: true,
		select: { id: true },
	});

	const nsfwIds = files.filter(({ isNSFW }) => isNSFW).map(({ id }) => id);

	await markAsNSFW(
		created.map(({ id }) => id).filter((id) => nsfwIds.includes(id)),
		tx
	);
};
