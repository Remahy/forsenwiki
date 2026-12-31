import prisma from '#lib/prisma.server.js';
import { ACTIVITY_TYPES } from '#lib/constants/activity.js';
import { createActivity } from '#lib/db/activity/create.js';
import { ContentInUseError } from '#lib/errors/ContentInUse.js';
import { ContentProtectedError } from '#lib/errors/ContentProtected.js';
import { ContentLinkedError } from '#lib/errors/ContentLinked.js';
import { isForeignKeyViolation } from '#lib/db/isForeignKeyViolation.js';
import { WIKI_LINK_HASH } from '#lib/constants/content.server.js';
import { deleteContentDescription } from './description';

/**
 * @typedef {{ id: string, hash: string, name: string, type: string | null, contentType: string | null, contentLength: number | null, metadata: Prisma.Prisma.JsonValue }} ContentSnapshot
 */

/**
 * Content no activity points to, such as a failed upload.
 * Content a post links to, and the PUBLIC_DOMAIN link, are refused.
 * @param {string} id
 * @param {string | null} userId
 * @param {{ isForced?: boolean, explanation?: string }} [options] `isForced` also deletes content that is in use.
 */
export const deleteContent = async (id, userId, options = {}) => {
	try {
		return await deleteContentRow(id, userId, options);
	} catch (err) {
		// The database refuses it when an article saved in the meantime uses it.
		if (isForeignKeyViolation(err)) {
			throw ContentInUseError();
		}

		throw err;
	}
};

/**
 * @param {string} id
 * @param {string | null} userId
 * @param {{ isForced?: boolean, explanation?: string }} options
 */
const deleteContentRow = (id, userId, { isForced, explanation }) => {
	return prisma.$transaction(async (tx) => {
		if (isForced) {
			await tx.yPostContent.deleteMany({ where: { contentId: id } });
		}

		const usages = await tx.yPostContent.count({ where: { contentId: id, postId: { not: id } } });

		if (usages) {
			throw ContentInUseError(usages);
		}

		// Deleting the description would leave those links dead.
		const links = await tx.yPostRelation.count({
			where: { toPostId: id, isSystem: false, fromPostId: { not: id } },
		});

		if (links && !isForced) {
			throw ContentLinkedError(links);
		}

		const { contentLength, ...content } = await tx.content.findUniqueOrThrow({
			where: { id },
			select: {
				id: true,
				hash: true,
				name: true,
				type: true,
				contentType: true,
				contentLength: true,
				metadata: true,
			},
		});

		if (content.hash === WIKI_LINK_HASH) {
			throw ContentProtectedError();
		}

		/** @type {ContentSnapshot} */
		const contentSnapshot = {
			...content,
			contentLength: contentLength === null ? null : Number(contentLength),
		};

		const { count } = await tx.activity.updateMany({
			where: { contentId: id },
			data: { contentSnapshot },
		});

		const activity = count
			? await createActivity(tx, {
					type: ACTIVITY_TYPES.CONTENT_DELETE,
					userId,
					contentSnapshot,
					explanation,
				})
			: null;

		await deleteContentDescription(tx, id);
		await tx.content.delete({ where: { id } });

		return { content, activity };
	});
};
