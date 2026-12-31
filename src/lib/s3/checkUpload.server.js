import { UNCONFIRMED_UPLOAD } from '#lib/db/content/unconfirmed.js';
import prisma from '#lib/prisma.server.js';
import { storage } from './storage.server';

/**
 * @param {{ id: string, hash: string, contentType: string | null }} content
 * @throws If storage can't be reached.
 */
export const checkUpload = async ({ id, hash, contentType }) => {
	if (!storage) {
		throw new Error('File storage is not set up.');
	}

	const { delete: deleteFile, confirm } = storage;
	const result = await confirm({ hash, contentType });

	if (result.type !== 'refused') {
		return result;
	}

	// The row comes back if the file can't be deleted, so that the daily cleanup tries again.
	await prisma.$transaction(async (tx) => {
		const { count } = await tx.content.deleteMany({ where: { ...UNCONFIRMED_UPLOAD, id } });

		if (count) {
			await deleteFile(hash);
		}
	});

	return result;
};
