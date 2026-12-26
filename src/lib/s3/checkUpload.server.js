import { UNCONFIRMED_UPLOAD } from '$lib/db/content/unconfirmed';
import prisma from '$lib/prisma.server';
import { deleteByKey, readByKey } from './index.server';
import { getStoredFileError } from './storedFile.server';

/**
 * @param {{ id: string, hash: string, contentType: string | null }} content
 * @returns {Promise<{ type: 'ok' | 'missing' | 'refused', message?: string }>}
 * @throws If storage can't be reached.
 */
export const checkUpload = async ({ id, hash, contentType }) => {
	const file = await readByKey(hash);

	if (!file) {
		return { type: 'missing' };
	}

	const message = await getStoredFileError(file, contentType);

	if (!message) {
		return { type: 'ok' };
	}

	// The row comes back if the file can't be deleted, so that the daily cleanup tries again.
	await prisma.$transaction(async (tx) => {
		const { count } = await tx.content.deleteMany({ where: { ...UNCONFIRMED_UPLOAD, id } });

		if (count) {
			await deleteByKey(hash);
		}
	});

	return { type: 'refused', message };
};
