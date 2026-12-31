import { getBlockedFileMessage, getBlockedFiles } from '#lib/db/blockedFile/read.js';
import { UNCONFIRMED_UPLOAD } from '#lib/db/content/unconfirmed.js';
import { STATIC_DOMAIN } from '#lib/environment/environment.js';
import prisma from '#lib/prisma.server.js';
import { checkUpload } from './checkUpload.server';

/**
 * @typedef {{ index: number, hash: string, message?: string }} FailedUpload
 */

/**
 * @param {string} hash
 */
const isOnCDN = async (hash) => {
	const { status } = await fetch(`${STATIC_DOMAIN}/${hash}`, { method: 'HEAD' });

	return status === 200;
};

/**
 * @param {Array<{ index: number, hash: string }>} hashes
 * @returns {Promise<FailedUpload[]>} With a message if the file was refused, otherwise it is missing.
 */
export const validateUploads = async (hashes) => {
	const allHashes = hashes.map(({ hash }) => hash);
	const [unconfirmed, blockedFiles] = await Promise.all([
		prisma.content.findMany({
			where: { ...UNCONFIRMED_UPLOAD, hash: { in: allHashes } },
			select: { id: true, hash: true, contentType: true },
		}),
		getBlockedFiles(allHashes),
	]);

	const results = await Promise.all(
		hashes.map(async ({ index, hash }) => {
			const blocked = blockedFiles.find((file) => file.hash === hash);

			if (blocked) {
				return { index, hash, message: getBlockedFileMessage(blocked) };
			}

			const content = unconfirmed.find((upload) => upload.hash === hash);

			if (!content) {
				return (await isOnCDN(hash)) ? null : { index, hash };
			}

			const { type, message } = await checkUpload(content);

			return type === 'ok' ? null : { index, hash, message };
		})
	);

	return results.filter((result) => result !== null);
};

/**
 * @param {string[]} hashes
 * @param {string} authorId
 */
export const pruneFailedUploads = (hashes, authorId) => {
	return prisma.content.deleteMany({
		where: { hash: { in: hashes }, authorId, usedIn: { none: {} } },
	});
};
