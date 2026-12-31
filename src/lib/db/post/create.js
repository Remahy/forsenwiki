import prisma from '#lib/prisma.server.js';
import { ACTIVITY_TYPES } from '#lib/constants/activity.js';
import { getSystemExplanation } from '#lib/utils/systemExplanation.js';
import { contentUploadActivities, createActivity } from '#lib/db/activity/create.js';
import { LEXICAL_Y } from '#lib/y/rows.js';
import { syncPostContent } from './content';
import { createAddedContents } from '#lib/db/content/add.js';
import { createLinkContents } from '#lib/db/content/link.js';

/**
 * @typedef {{ title: { raw: string, sanitized: string }, data: { content: string }, ids: string[], disclaimerTags?: string[], imageHashes?: string[], contentHashes?: string[], addedFiles?: import('#lib/db/content/add.js').AddedFile[], externalLinks?: string[], missingArticles?: string[] }} CreatePostData
 * @typedef {{ user: { name: string, id: string }, byteLength: number, isModerator?: boolean, type: import('#lib/constants/constants.js').Y_POST_TYPES_VALUES }} CreatePostMetadata
 */

/**
 * @param {CreatePostData} postData
 * @param {CreatePostMetadata} metadata
 */
export const createPost = async (
	{
		title,
		data,
		ids,
		disclaimerTags,
		imageHashes = [],
		contentHashes = [],
		addedFiles = [],
		externalLinks = [],
		missingArticles = [],
	},
	metadata
) => {
	const outRelations = ids.map((id) => ({ isSystem: false, toPostId: id }));
	const disclaimerTagRelations = (disclaimerTags ?? []).map((tag) => ({
		isSystem: true,
		toPostId: tag,
	}));

	const { user, byteLength, isModerator = false } = metadata;
	const addedHashes = addedFiles.map(({ hash }) => hash);

	const { post, postUpdate } = await prisma.$transaction(async (tx) => {
		// Create yPost
		const post = await tx.yPost.create({
			data: {
				rawTitle: title.raw,
				title: title.sanitized,
				outRelations: {
					createMany: {
						data: [
							{
								isSystem: true,
								toPostId: metadata.type,
							},
							...disclaimerTagRelations,
							...outRelations,
						],
						skipDuplicates: true,
					},
				},
				// Update's byteLength is the current total byteLength on creation.
				totalByteLength: metadata.byteLength,
			},
			select: {
				id: true,
				title: true,
				rawTitle: true,
				createdTimestamp: true,
			},
			// @ts-ignore
			_metadata: {
				user,
				byteLength,
			},
		});

		const postUpdate = await tx.yPostUpdate.create({
			data: {
				...data,
				format: LEXICAL_Y,
				post: {
					connect: {
						id: post.id,
					},
				},
				metadata: {
					create: {
						user: {
							connect: {
								id: user.id,
							},
						},
						byteLength,
						newTitle: post.rawTitle,
					},
				},
			},
		});

		await createAddedContents(tx, { files: addedFiles, userId: user.id, isModerator });

		const linkHashes = await createLinkContents(tx, { authorId: user.id, urls: externalLinks });

		await syncPostContent(tx, {
			postId: post.id,
			postUpdate,
			hashes: [...contentHashes, ...linkHashes],
		});

		await createActivity(tx, {
			type: ACTIVITY_TYPES.ARTICLE_CREATE,
			explanation: getSystemExplanation({ missingArticles }),
			userId: user.id,
			postId: post.id,
			postUpdateId: postUpdate.id,
			createdTimestamp: postUpdate.createdTimestamp,
			children: await contentUploadActivities(tx, {
				authorId: user.id,
				hashes: [...imageHashes, ...addedHashes],
				addedHashes,
			}),
		});

		return { post, postUpdate };
	});

	return {
		...post,
		postUpdate: {
			id: postUpdate.id,
		},
	};
};
