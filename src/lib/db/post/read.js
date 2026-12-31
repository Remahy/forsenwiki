import prisma from '#lib/prisma.server.js';
import { SYSTEM, Y_POST_TYPES } from '#lib/constants/constants.js';
import { toSnippet } from '#lib/utils/snippet.js';

/**
 * @param {string} title
 */
export async function readYPostUpdatesByTitle(title) {
	return prisma.yPost.findFirst({
		where: {
			title: {
				equals: title,
				mode: 'insensitive',
			},
		},
		include: {
			outRelations: {
				select: {
					isSystem: true,
					toPost: {
						select: {
							title: true,
							postUpdates: {
								select: {
									id: true,
								},
								take: 1,
							},
						},
					},
					toPostId: true,
				},
			},
			postUpdates: {
				select: {
					content: true,
					format: true,
					metadata: {
						select: {
							userId: true,
						},
					},
				},
				orderBy: {
					createdTimestamp: 'asc',
				},
			},
		},
	});
}

/**
 * @param {string} title
 */
export async function readYPostUpdatesWithIdByTitle(title) {
	return prisma.yPost.findFirst({
		where: {
			title: {
				equals: title,
				mode: 'insensitive',
			},
		},
		include: {
			outRelations: {
				select: {
					isSystem: true,
					toPost: {
						select: {
							postUpdates: {
								select: {
									id: true,
								},
								take: 1,
							},
						},
					},
					toPostId: true,
				},
			},
			postUpdates: {
				select: {
					id: true,
					createdTimestamp: true,
					content: true,
					format: true,
					metadata: {
						select: {
							userId: true,
							byteLength: true,
							newTitle: true,
							oldTitle: true,
						},
					},
				},
				orderBy: {
					createdTimestamp: 'asc',
				},
			},
		},
	});
}

/**
 * @param {string} title
 */
export async function readYPostUpdatesIdsByTitle(title) {
	return prisma.yPost.findFirst({
		where: {
			title: {
				equals: title,
				mode: 'insensitive',
			},
		},
		include: {
			outRelations: {
				select: {
					isSystem: true,
					toPost: {
						select: {
							postUpdates: {
								select: {
									id: true,
								},
								take: 1,
							},
						},
					},
					toPostId: true,
				},
			},
			postUpdates: {
				select: {
					id: true,
					createdTimestamp: true,
					format: true,
					metadata: {
						select: {
							user: {
								select: {
									name: true,
									id: true,
								},
							},
							byteLength: true,
							newTitle: true,
							oldTitle: true,
						},
					},
				},
				orderBy: {
					createdTimestamp: 'desc',
				},
			},
		},
	});
}

/**
 * @param {string} title
 */
export async function readYPostByTitle(title) {
	return prisma.yPost.findFirst({
		where: {
			title: {
				equals: title,
				mode: 'insensitive',
			},
		},
		include: {
			html: {
				select: {
					content: true,
					text: true,
					image: true,
				},
			},
			outRelations: {
				select: {
					isSystem: true,
					toPost: {
						select: {
							postUpdates: {
								select: {
									id: true,
								},
								take: 1,
							},
						},
					},
					toPostId: true,
				},
			},
		},
	});
}

/** @param {string} postId */
export async function readSystemYPostRelations(postId) {
	return prisma.yPostRelation.findMany({
		where: {
			isSystem: true,
			fromPostId: postId,
		},
	});
}

/** @param {string} title */
export async function readAuthorsForYPostByTitle(title) {
	return prisma.yPostUpdateMetadata.findMany({
		where: {
			userId: { not: SYSTEM },
			postUpdate: { post: { title } },
		},
		orderBy: { postUpdate: { createdTimestamp: 'asc' } },
		distinct: ['userId'],
		select: { user: { select: { name: true, id: true } } },
	});
}

/**
 * @param {string[]} ids
 */
export async function readYPostsByIds(ids) {
	return prisma.yPost.findMany({
		where: {
			id: {
				in: ids,
			},
		},
	});
}

/**
 * @param {string[]} ids
 * @returns {Promise<string[]>}
 */
export async function readMissingYPostIds(ids) {
	const found = await prisma.yPost.findMany({ where: { id: { in: ids } }, select: { id: true } });
	const existing = new Set(found.map(({ id }) => id));

	return ids.filter((id) => !existing.has(id));
}

/** @param {string} postId */
export async function readYPostTitlesLinkingTo(postId) {
	return prisma.yPost.findMany({
		where: { outRelations: { some: { isSystem: false, toPostId: postId } } },
		select: { title: true },
	});
}

/** @param {string} postId */
export async function readYPostTitlesLinkedFrom(postId) {
	return prisma.yPost.findMany({
		where: { inRelations: { some: { isSystem: false, fromPostId: postId } } },
		select: { title: true },
	});
}

/**
 * @param {string} title
 */
export async function readRelationsToYPostTitle(title) {
	return prisma.yPost.findMany({
		where: {
			title: { not: title },
			outRelations: {
				some: {
					toPost: {
						title,
					},
				},
			},
		},
		select: {
			title: true,
			rawTitle: true,
		},
		orderBy: {
			lastUpdated: 'asc',
		},
	});
}

export async function readAllArticleTitles() {
	return prisma.yPost.findMany({
		where: {
			outRelations: {
				some: {
					isSystem: true,
					toPostId: Y_POST_TYPES.ARTICLE,
				},
			},
		},
		select: {
			title: true,
			rawTitle: true,
		},
	});
}

/**
 * @typedef {{
 *	title: string,
 *	rawTitle: string,
 *	image: string | null,
 *	snippet: string | null,
 *	linkCount: number
 * }} MostLinkedArticle
 */

const articleWhere = {
	outRelations: { some: { isSystem: true, toPostId: Y_POST_TYPES.ARTICLE } },
};

export async function readMostLinkedArticles(take = 8) {
	const counts = await prisma.yPostRelation.groupBy({
		by: ['toPostId'],
		where: {
			isSystem: false,
			// Only links from articles count.
			fromPost: articleWhere,
			toPost: articleWhere,
		},
		_count: { fromPostId: true },
		orderBy: { _count: { fromPostId: 'desc' } },
		take,
	});

	const posts = await prisma.yPost.findMany({
		where: { id: { in: counts.map((c) => c.toPostId) } },
		select: {
			id: true,
			title: true,
			rawTitle: true,
			html: { select: { image: true, text: true } },
		},
	});

	const byId = new Map(posts.map((p) => [p.id, p]));

	/** @type {MostLinkedArticle[]} */
	const result = [];

	for (const { toPostId, _count } of counts) {
		const post = byId.get(toPostId);
		if (post) {
			result.push({
				title: post.title,
				rawTitle: post.rawTitle,
				image: post.html?.image ?? null,
				snippet: post.html?.text ? toSnippet(post.html.text, 32) : null,
				linkCount: _count.fromPostId,
			});
		}
	}

	return result;
}

/** @param {string} postId */
export async function readHTMLForYPost(postId) {
	return prisma.html.findUnique({
		where: { postId },
		select: { content: true, text: true, image: true },
	});
}
