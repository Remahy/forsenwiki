import { subDays, subSeconds } from 'date-fns';

import { UPLOAD_LINK_SECONDS } from '#lib/constants/content.js';
import prisma from '#lib/prisma.server.js';
import { storage } from '#lib/s3/storage.server.js';

/** Twice as long as the limits look back, so that every link is seen by the daily cleanup after it expired. */
const KEPT_DAYS = 2;

/**
 * A link still works after its content was deleted. Nothing else knows about a file uploaded that way.
 * @param {Date} [now]
 * @returns {Promise<number>} The files without content.
 */
export const pruneUploadLinks = async (now = new Date()) => {
	if (!storage) {
		return 0;
	}

	const linkExpiry = subSeconds(now, UPLOAD_LINK_SECONDS);

	const links = await prisma.uploadLink.groupBy({
		by: ['hash'],
		having: { createdTimestamp: { _max: { lt: linkExpiry } } },
	});

	/** @type {string[]} */
	const failed = [];
	let count = 0;

	for (const { hash } of links) {
		const content = await prisma.content.findUnique({ where: { hash }, select: { id: true } });

		if (content) {
			continue;
		}

		try {
			await storage.delete(hash);
			count++;
		} catch (err) {
			console.warn(`Could not delete the file ${hash}.`, err);
			failed.push(hash);
		}
	}

	// Without its link, a file that is still there would never be found again.
	await prisma.uploadLink.deleteMany({
		where: { createdTimestamp: { lt: subDays(now, KEPT_DAYS) }, hash: { notIn: failed } },
	});

	return count;
};
