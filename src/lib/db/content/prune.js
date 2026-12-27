import { subHours } from 'date-fns';

import { CLOUDFLARE_R2_SECRET_ACCESS_KEY } from '$env/static/private';
import { UPLOAD_WINDOW_HOURS } from '$lib/constants/content';
import prisma from '$lib/prisma.server';
import { pruneUploadLinks } from '$lib/db/uploadLink/prune';
import { checkUpload } from '$lib/s3/checkUpload.server';
import { UNCONFIRMED_UPLOAD } from './unconfirmed';

const DAY = 24 * 60 * 60 * 1000;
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
	if (!CLOUDFLARE_R2_SECRET_ACCESS_KEY) {
		return;
	}

	const prune = async () => {
		try {
			const count = await pruneUnuploadedContent();

			if (count) {
				console.log(`Deleted ${count} uploads that never reached storage or were refused.`);
			}

			// Afterwards, as deleting content is what leaves files behind.
			await pruneUploadLinks();
		} catch (err) {
			console.error('Could not clean up uploads.', err);
		}
	};

	prune();
	setInterval(prune, DAY).unref();
};
