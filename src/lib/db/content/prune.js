import { subHours } from 'date-fns';

import { UPLOAD_WINDOW_HOURS } from '#lib/constants/content.js';
import prisma from '#lib/prisma.server.js';
import { removeBlockedFiles } from '#lib/db/blockedFile/remove.js';
import { pruneUploadLinks } from '#lib/db/uploadLink/prune.js';
import { checkUpload } from '#lib/s3/checkUpload.server.js';
import { storage } from '#lib/s3/storage.server.js';
import { getFileBatches } from './list';
import { UNCONFIRMED_UPLOAD } from './unconfirmed';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const CHECKS_AT_ONCE = 20;

/**
 * @param {Date} now
 * @returns {Prisma.Prisma.ContentWhereInput}
 */
const unconfirmedUploads = (now) => ({
	...UNCONFIRMED_UPLOAD,
	createdTimestamp: { lt: subHours(now, UPLOAD_WINDOW_HOURS) },
});

/**
 * @param {Parameters<typeof checkUpload>[0]} content
 */
const tryCheckUpload = async (content) => {
	try {
		return await checkUpload(content);
	} catch (err) {
		console.warn(`Could not check the upload ${content.hash}.`, err);

		return null;
	}
};

/**
 * @param {Date} [now]
 * @returns {Promise<number>}
 */
export const pruneUnuploadedContent = async (now = new Date()) => {
	const candidates = await prisma.content.findMany({
		where: unconfirmedUploads(now),
		select: { id: true, hash: true, contentType: true },
	});

	/** @type {string[]} */
	const missing = [];
	let refused = 0;
	for (let index = 0; index < candidates.length; index += CHECKS_AT_ONCE) {
		const batch = candidates.slice(index, index + CHECKS_AT_ONCE);
		const results = await Promise.all(batch.map(tryCheckUpload));

		missing.push(
			...batch.filter((_content, at) => results[at]?.type === 'missing').map(({ id }) => id)
		);
		refused += results.filter((result) => result?.type === 'refused').length;
	}

	if (!missing.length) {
		return refused;
	}

	// Confirmed or used since it was listed is kept.
	const { count } = await prisma.content.deleteMany({
		where: { ...unconfirmedUploads(now), id: { in: missing } },
	});

	return count + refused;
};

export const startContentPruning = () => {
	// Without storage nothing is ever uploaded, so every file would look missing.
	if (!storage) {
		return;
	}

	const { saveList } = storage;

	const prune = async () => {
		let wait = DAY;

		try {
			// First, or files that storage doesn't know yet would look missing below.
			const blocked = await saveList?.(getFileBatches());

			await removeBlockedFiles(blocked ?? []);

			const count = await pruneUnuploadedContent();

			if (count) {
				console.log(`Deleted ${count} uploads that never reached storage or were refused.`);
			}

			// Afterwards, as deleting content is what leaves files behind.
			await pruneUploadLinks();
		} catch (err) {
			console.error('Could not clean up uploads. Trying again in an hour.', err);
			wait = HOUR;
		}

		setTimeout(prune, wait).unref();
	};

	prune();
};
