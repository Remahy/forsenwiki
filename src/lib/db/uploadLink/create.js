import { subDays } from 'date-fns';

import { UPLOAD_MAX_FILES_PER_HOUR, UPLOAD_MAX_GIB_PER_DAY } from '$app/env/private';
import { UploadLimitError } from '#lib/errors/UploadLimit.js';
import { getUploadLimitError } from './limits';

const getLimits = () => ({
	filesPerHour: Number(UPLOAD_MAX_FILES_PER_HOUR) || 100,
	bytesPerDay: (Number(UPLOAD_MAX_GIB_PER_DAY) || 5) * 1024 ** 3,
});

/**
 * @param {Prisma.Prisma.TransactionClient} tx
 * @param {{ userId: string, isModerator: boolean, files: { hash: string, contentLength: number }[] }} arg1
 * @param {Date} [now]
 * @throws {import('#lib/errors/ErrorWithCode.js').ErrorWithCode}
 */
export const createUploadLinks = async (tx, { userId, isModerator, files }, now = new Date()) => {
	if (!files.length) {
		return;
	}

	if (!isModerator) {
		// One request at a time for each person, or several at once would all fit under the limit.
		await tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;

		const links = await tx.uploadLink.findMany({
			where: { userId, createdTimestamp: { gt: subDays(now, 1) } },
			select: { hash: true, contentLength: true, createdTimestamp: true },
			orderBy: { createdTimestamp: 'asc' },
		});

		const message = getUploadLimitError(
			links.map(({ contentLength, ...link }) => ({ ...link, size: Number(contentLength) })),
			files.map(({ hash, contentLength }) => ({ hash, size: contentLength })),
			getLimits(),
			now
		);

		if (message) {
			throw UploadLimitError(message);
		}
	}

	await tx.uploadLink.createMany({
		data: files.map(({ hash, contentLength }) => ({
			userId,
			hash,
			contentLength,
			createdTimestamp: now,
		})),
	});
};
