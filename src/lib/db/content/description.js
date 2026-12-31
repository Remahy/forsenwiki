import prisma from '#lib/prisma.server.js';
import { DISCLAIMER_TAGS, Y_POST_TYPES } from '#lib/constants/constants.js';
import { getContentTitle } from '#lib/utils/contentTitle.js';

/** @param {{ id: string, name: string }} content */
export const getDescriptionPost = ({ id, name }) => ({
	id,
	contentId: id,
	title: getContentTitle(id),
	rawTitle: name,
});

/**
 * @param {string[]} ids
 * @param {Prisma.PrismaClient | Prisma.Prisma.TransactionClient} [tx]
 * @returns {Promise<string[]>}
 */
export const createContentDescriptions = async (ids, tx = prisma) => {
	if (!ids.length) {
		return [];
	}

	const contents = await tx.content.findMany({
		where: { id: { in: ids } },
		select: { id: true, name: true },
	});

	if (!contents.length) {
		return [];
	}

	// The content's id, so an internal link to the description is a link to the content.
	// This also skips the hook on create, because of createMany.
	await tx.yPost.createMany({
		data: contents.map(getDescriptionPost),
		skipDuplicates: true,
	});

	await tx.yPostRelation.createMany({
		data: contents.map(({ id }) => ({
			fromPostId: id,
			toPostId: Y_POST_TYPES.CONTENT,
			isSystem: true,
		})),
		skipDuplicates: true,
	});

	return contents.map(({ id }) => id);
};

/**
 * @param {string[]} ids
 * @param {Prisma.PrismaClient | Prisma.Prisma.TransactionClient} [tx]
 */
export const markAsNSFW = async (ids, tx = prisma) => {
	const descriptionIds = await createContentDescriptions(ids, tx);

	await tx.yPostRelation.createMany({
		data: descriptionIds.map((id) => ({
			fromPostId: id,
			toPostId: DISCLAIMER_TAGS.NSFW,
			isSystem: true,
		})),
		skipDuplicates: true,
	});
};

/**
 * @param {Prisma.PrismaClient | Prisma.Prisma.TransactionClient} tx
 * @param {string} contentId
 */
export const deleteContentDescription = async (tx, contentId) => {
	await tx.yPostUpdateMetadata.deleteMany({ where: { postUpdate: { postId: contentId } } });
	await tx.html.deleteMany({ where: { postId: contentId } });
	await tx.yPost.deleteMany({ where: { contentId } });
};
