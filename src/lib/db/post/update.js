import prisma from '#lib/prisma.server.js';
import { AVAILABLE_DISCLAIMER_TAGS } from '#lib/constants/constants.js';
import { ACTIVITY_TYPES } from '#lib/constants/activity.js';
import { getSystemExplanation } from '#lib/utils/systemExplanation.js';
import { contentUploadActivities, createActivity } from '#lib/db/activity/create.js';
import { LEXICAL_Y } from '#lib/y/rows.js';
import { postYRelationDeleteByFromPostId } from './delete';
import { syncPostContent } from './content';
import { createAddedContents } from '#lib/db/content/add.js';
import { createLinkContents } from '#lib/db/content/link.js';

/**
 * @typedef {{ post: Pick<Prisma.YPost, 'id' | 'rawTitle' | 'title'>,
 *   outRelations: Omit<Prisma.YPostRelation, 'fromPostId'>[],
 *   disclaimerTags?: string[],
 *   metadata: { totalByteLength: number }
 * }} UpdateYPost
 */

/**
 * @param {Prisma.PrismaClient | Prisma.Prisma.TransactionClient} tx
 * @param {UpdateYPost} arg2
 * @returns {Promise<{ oldTags: string[], newTags: string[] } | null>}
 */
const updateYPost = async (tx, { post, outRelations, disclaimerTags, metadata }) => {
	await postYRelationDeleteByFromPostId(tx, post.id);

	/** @type {string[]} */
	let oldTags = [];

	if (disclaimerTags) {
		const current = await tx.yPostRelation.findMany({
			where: { fromPostId: post.id, isSystem: true, toPostId: { in: AVAILABLE_DISCLAIMER_TAGS } },
			select: { toPostId: true },
		});
		oldTags = current.map(({ toPostId }) => toPostId);

		await tx.yPostRelation.deleteMany({
			where: { fromPostId: post.id, isSystem: true, toPostId: { in: AVAILABLE_DISCLAIMER_TAGS } },
		});
	}

	const disclaimerTagRelations = (disclaimerTags ?? []).map((tag) => ({
		isSystem: true,
		toPostId: tag,
	}));

	await tx.yPost.update({
		where: {
			id: post.id,
		},
		data: {
			outRelations: {
				createMany: {
					data: [...disclaimerTagRelations, ...outRelations],
					skipDuplicates: true,
				},
			},
			totalByteLength: metadata.totalByteLength,
			lastUpdated: new Date(),
		},
	});

	if (!disclaimerTags) {
		return null;
	}

	const newTags = AVAILABLE_DISCLAIMER_TAGS.filter((tag) => disclaimerTags.includes(tag));
	const changed =
		newTags.length !== oldTags.length || newTags.some((tag) => !oldTags.includes(tag));

	return changed
		? { oldTags: AVAILABLE_DISCLAIMER_TAGS.filter((tag) => oldTags.includes(tag)), newTags }
		: null;
};

/**
 * Create YPostUpdateMetadata, & YPostUpdate
 * @param {Prisma.PrismaClient | Prisma.Prisma.TransactionClient} tx
 * @param {Pick<Prisma.YPostUpdate, 'content' | 'format' | 'postId'>} data
 * @param {{ user: { id: string }, byteLength: number, newTitle?: string, oldTitle?: string }} metadata
 */
const createYPostUpdate = async (tx, data, metadata) => {
	const { user, byteLength } = metadata;
	const row = await tx.yPostUpdateMetadata
		.create({
			data: {
				user: {
					connect: {
						id: user.id,
					},
				},
				byteLength,
				postUpdate: {
					create: {
						...data,
					},
				},
				newTitle: metadata.newTitle,
				oldTitle: metadata.oldTitle,
			},
		})
		.postUpdate({ select: { id: true, createdTimestamp: true, postId: true } });

	return /** @type {NonNullable<typeof row>} */ (row);
};

/**
 * @typedef {{ post: Prisma.YPost, outRelations: Omit<Prisma.YPostRelation, 'fromPostId'>[], disclaimerTags?: string[], content: string, newImageHashes?: string[], contentHashes?: string[], addedFiles?: import('#lib/db/content/add.js').AddedFile[], externalLinks?: string[], missingArticles?: string[], isFirstUpdate?: boolean }} UpdatePostData
 * @typedef {{ user: { id: string }, byteLength: number, totalByteLength: number, isModerator?: boolean, newTitle?: string, oldTitle?: string }} UpdatePostMetadata
 */

/**
 * @param {UpdatePostData} data
 * @param {UpdatePostMetadata} metadata
 */
export const updatePost = async (data, metadata) => {
	const {
		post,
		outRelations,
		disclaimerTags,
		content,
		newImageHashes = [],
		contentHashes = [],
		addedFiles = [],
		externalLinks = [],
		missingArticles = [],
		isFirstUpdate = false,
	} = data;
	const addedHashes = addedFiles.map(({ hash }) => hash);
	const uploadHashes = [...newImageHashes, ...addedHashes];

	return prisma.$transaction(async (tx) => {
		const tagChange = await updateYPost(tx, {
			post,
			outRelations,
			disclaimerTags,
			metadata,
		});

		/** @type {Pick<Prisma.YPostUpdate, 'content' | 'format' | 'postId'>} */
		const dataToInsert = {
			content,
			format: LEXICAL_Y,
			postId: post.id,
		};

		/** @type {import('#lib/db/activity/create.js').ActivityData[]} */
		const childActivities = [];

		const row = await createYPostUpdate(tx, dataToInsert, metadata);

		await createAddedContents(tx, {
			files: addedFiles,
			userId: metadata.user.id,
			isModerator: metadata.isModerator ?? false,
		});

		const linkHashes = await createLinkContents(tx, {
			authorId: metadata.user.id,
			urls: externalLinks,
		});

		await syncPostContent(tx, {
			postId: post.id,
			postUpdate: row,
			hashes: [...contentHashes, ...linkHashes],
		});

		const activity = {
			userId: metadata.user.id,
			postId: post.id,
			postUpdateId: row.id,
			createdTimestamp: row.createdTimestamp,
		};

		if (metadata.newTitle) {
			childActivities.push({ ...activity, type: ACTIVITY_TYPES.ARTICLE_RENAME });
		}

		if (tagChange) {
			childActivities.push({ ...activity, type: ACTIVITY_TYPES.ARTICLE_RETAG, ...tagChange });
		}

		if (uploadHashes.length) {
			const contents = await contentUploadActivities(tx, {
				authorId: metadata.user.id,
				hashes: uploadHashes,
				addedHashes,
			});

			childActivities.push(...contents);
		}

		await createActivity(tx, {
			...activity,
			type: isFirstUpdate ? ACTIVITY_TYPES.ARTICLE_CREATE : ACTIVITY_TYPES.ARTICLE_UPDATE,
			explanation: getSystemExplanation({ missingArticles }),
			children: childActivities,
		});

		return row;
	});
};

/**
 * @param {{ post: Prisma.YPost, newTitle: { sanitized: string, raw: string } }} data
 */
export const updatePostTitle = async (data) => {
	const { post, newTitle } = data;

	return prisma.yPost.update({
		where: {
			id: post.id,
		},
		data: {
			title: newTitle.sanitized,
			rawTitle: newTitle.raw,
		},
	});
};
