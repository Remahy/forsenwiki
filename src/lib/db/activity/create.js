import { ACTIVITY_TYPES } from '#lib/constants/activity.js';

/**
 * @typedef {{
 *   type: import('#lib/constants/activity.js').ActivityType,
 *   explanation?: string,
 *   userId?: string | null,
 *   postId?: string,
 *   postUpdateId?: string,
 *   contentId?: string,
 *   contentSnapshot?: import('#lib/db/content/delete.js').ContentSnapshot,
 *   oldName?: string,
 *   newName?: string,
 *   oldTags?: string[],
 *   newTags?: string[],
 *   createdTimestamp?: Date,
 * }} ActivityData
 */

/**
 * @param {Prisma.PrismaClient | Prisma.Prisma.TransactionClient} tx
 * @param {ActivityData & { children?: ActivityData[] }} activity
 */
export const createActivity = async (tx, { children = [], ...activity }) => {
	return tx.activity.create({
		data: { ...activity, children: { create: children } },
		select: { id: true },
	});
};

/**
 * Content without activities.
 * @param {Prisma.PrismaClient | Prisma.Prisma.TransactionClient} tx
 * @param {{ authorId: string, ids?: string[], hashes?: string[], addedHashes?: string[] }} where
 * @returns {Promise<ActivityData[]>}
 */
export const contentUploadActivities = async (tx, { authorId, ids, hashes, addedHashes = [] }) => {
	const contents = await tx.content.findMany({
		where: {
			authorId,
			activities: { none: {} },
			...(ids ? { id: { in: ids } } : {}),
			...(hashes ? { hash: { in: hashes } } : {}),
		},
		select: { id: true, hash: true, createdTimestamp: true },
		orderBy: [{ createdTimestamp: 'asc' }, { id: 'asc' }],
	});

	return contents.map(({ id, hash, createdTimestamp }) => ({
		type: addedHashes.includes(hash) ? ACTIVITY_TYPES.CONTENT_ADD : ACTIVITY_TYPES.CONTENT_UPLOAD,
		userId: authorId,
		contentId: id,
		createdTimestamp,
	}));
};
