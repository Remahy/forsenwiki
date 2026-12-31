import { DISCLAIMER_TAGS } from '#lib/constants/constants.js';

/**
 * Newest or oldest first, ties broken by id,
 * so articles and content merge into one order that a page can continue from.
 * @param {'asc' | 'desc'} orderBy
 * @returns {[{ createdTimestamp: 'asc' | 'desc' }, { id: 'asc' | 'desc' }]}
 */
export const pageOrder = (orderBy) => [{ createdTimestamp: orderBy }, { id: orderBy }];

/**
 * @param {'asc' | 'desc'} orderBy
 * @param {import('#lib/api/search/cursor.js').SearchCursor | null} after
 * @returns {Prisma.Prisma.YPostWhereInput & Prisma.Prisma.ContentWhereInput}
 */
export const rowsAfter = (orderBy, after) => {
	if (!after) {
		return {};
	}

	const { createdTimestamp, id } = after;
	if (orderBy === 'asc') {
		return {
			OR: [{ createdTimestamp: { gt: createdTimestamp } }, { createdTimestamp, id: { gt: id } }],
		};
	}

	return {
		OR: [{ createdTimestamp: { lt: createdTimestamp } }, { createdTimestamp, id: { lt: id } }],
	};
};

export const NSFW_TAG = /** @satisfies {Prisma.Prisma.YPost$outRelationsArgs} */ ({
	where: { isSystem: true, toPostId: DISCLAIMER_TAGS.NSFW },
	select: { toPostId: true },
});

export const ARTICLE_SELECT = /** @satisfies {Prisma.Prisma.YPostSelect} */ ({
	outRelations: NSFW_TAG,
	html: { select: { content: true, text: true, image: true } },
	id: true,
	rawTitle: true,
	createdTimestamp: true,
	title: true,
});

/**
 * Articles found by title, also used to find the content they use.
 * @param {string} query
 * @returns {Prisma.Prisma.YPostWhereInput}
 */
export const articleMatches = (query) => ({
	OR: [
		{ rawTitle: { contains: query, mode: 'insensitive' } },
		{ title: { contains: query, mode: 'insensitive' } },
		{ id: { equals: query } },
	],
});

/**
 * Articles edited by the user with that name or id.
 * @param {string} query
 * @returns {Prisma.Prisma.YPostWhereInput}
 */
export const editorMatches = (query) => ({
	postUpdates: {
		some: {
			metadata: {
				OR: [{ user: { name: query.toLowerCase() } }, { user: { id: query.toLowerCase() } }],
			},
		},
	},
});

/**
 * Content by its uploader, name, hash or id, or used in an article found by title.
 * @param {string} query
 * @returns {Prisma.Prisma.ContentWhereInput}
 */
export const contentMatches = (query) => ({
	OR: [
		{ author: { name: query.toLowerCase() } },
		{ author: { id: query.toLowerCase() } },
		{ name: { contains: query.toLowerCase(), mode: 'insensitive' } },
		{ hash: { equals: query.toLowerCase() } },
		{ id: { equals: query } },
		{ usedIn: { some: { post: articleMatches(query) } } },
	],
});

/**
 * @template {object} W
 * @param {W} exact
 * @param {W} prefix
 * @returns {W[]}
 */
const getRanks = (exact, prefix) =>
	/** @type {W[]} */ ([exact, { AND: [prefix, { NOT: exact }] }, { NOT: { OR: [exact, prefix] } }]);

/**
 * @param {string} query
 * @returns {Prisma.Prisma.YPostWhereInput[]}
 */
export const getArticleRanks = (query) =>
	getRanks(
		{
			OR: [
				{ rawTitle: { equals: query, mode: 'insensitive' } },
				{ title: { equals: query, mode: 'insensitive' } },
				{ id: { equals: query } },
			],
		},
		{
			OR: [
				{ rawTitle: { startsWith: query, mode: 'insensitive' } },
				{ title: { startsWith: query, mode: 'insensitive' } },
			],
		}
	);

/**
 * @param {string} query
 * @returns {Prisma.Prisma.ContentWhereInput[]}
 */
export const getContentRanks = (query) =>
	getRanks(
		{
			OR: [
				{ name: { equals: query, mode: 'insensitive' } },
				{ hash: { equals: query.toLowerCase() } },
				{ id: { equals: query } },
			],
		},
		{ name: { startsWith: query, mode: 'insensitive' } }
	);

/**
 * No types is every type.
 * @param {string[]} contentTypes
 * @returns {Prisma.Prisma.ContentWhereInput}
 */
export const contentTypeMatches = (contentTypes) => ({
	type: contentTypes.length ? { in: contentTypes } : undefined,
});
