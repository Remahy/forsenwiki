import { json } from '@sveltejs/kit';
import prisma from '$lib/prisma.server.js';
import { toSnippet } from '$lib/utils/snippet';
import { parseCursor } from '$lib/api/search/cursor';
import { isContentTitle } from '$lib/utils/contentTitle';
import {
	ARTICLE_SELECT,
	NSFW_TAG,
	articleMatches,
	contentMatches,
	contentTypeMatches,
	editorMatches,
	getArticleRanks,
	getContentRanks,
	pageOrder,
	rowsAfter,
} from '$lib/db/search/conditions';
import { DEFAULT_SEARCH_ORDER, SEARCH_PAGE_SIZE, getSearchOrder } from '$lib/constants/search';

/**
 * @typedef {import('$lib/s3/limits.js').MimetypeType} MimetypeType
 * @typedef {{ title: string, rawTitle: string }} UsedInArticle
 */

const SHOWN_USED_IN = 3;

/**
 * @param {Prisma.Content & { usedIn?: Array<{ post: UsedInArticle }>, _count?: { usedIn: number }, description: { outRelations: unknown[] } | null }} content
 * @returns {QueryResult}
 */
const contentEntry = (content) => ({
	id: content.id,
	type: 'content',
	// @ts-ignore
	fileType: content.type,
	contentType: content.contentType,
	createdTimestamp: content.createdTimestamp,
	rawTitle: content.name,
	title: content.hash,
	isNSFW: !!content.description?.outRelations.length,
	usedIn: content._count?.usedIn
		? {
				articles: (content.usedIn ?? []).map(({ post }) => post),
				total: content._count.usedIn,
			}
		: undefined,
});

/**
 * The same order as `pageOrder`, so the last result is where the next page starts.
 * @param {QueryResult[]} results
 * @param {'asc' | 'desc'} orderBy
 */
const sortResults = (results, orderBy) => {
	const direction = orderBy === 'asc' ? 1 : -1;

	results.sort(
		(a, b) =>
			direction *
			(a.createdTimestamp.getTime() - b.createdTimestamp.getTime() ||
				(a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
	);
};

/**
 * @typedef {{ type?: 'content' | 'description', rawTitle: string, title: string, createdTimestamp: Date, id: string, fileType?: MimetypeType | typeof import('$lib/constants/content').LINK_CONTENT_TYPE, contentType?: string | null, usedIn?: { articles: UsedInArticle[], total: number }, isNSFW?: boolean, rank?: number, html?: { image: string | null, text: string | null } | null }} QueryResult
 */

/**
 * @param {string} query
 * @param {string[]} types
 * @param {{ contentTypes: string[], orderBy: 'asc' | 'desc', pageStart: ReturnType<typeof rowsAfter>, articleRank?: Prisma.Prisma.YPostWhereInput, contentRank?: Prisma.Prisma.ContentWhereInput }} options
 */
const findPage = async (
	query,
	types,
	{ contentTypes, orderBy, pageStart, articleRank = {}, contentRank = {} }
) => {
	const page = { orderBy: pageOrder(orderBy), take: SEARCH_PAGE_SIZE };

	/** @param {string} type */
	const isSearching = (type) => !types.length || types.includes(type);

	/** @type {Prisma.Prisma.YPostWhereInput[]} */
	const postTypes = [];
	if (isSearching('article')) {
		postTypes.push({ contentId: null });
	}
	// Only on request: a description has the same id as its content.
	if (types.includes('description')) {
		postTypes.push({ contentId: { not: null } });
	}

	const rawArticles = postTypes.length
		? prisma.yPost.findMany({
				where: {
					AND: [
						{ OR: postTypes },
						query ? { OR: [articleMatches(query), editorMatches(query)] } : {},
						pageStart,
						articleRank,
					],
				},
				select: ARTICLE_SELECT,
				...page,
			})
		: [];

	const description = { select: { outRelations: NSFW_TAG } };

	const rawContent = isSearching('content')
		? prisma.content.findMany({
				where: {
					AND: [
						query ? contentMatches(query) : {},
						contentTypeMatches(contentTypes),
						pageStart,
						contentRank,
					],
				},
				include: query
					? {
							description,
							// The articles the search found it through.
							usedIn: {
								where: { post: articleMatches(query) },
								select: { post: { select: { title: true, rawTitle: true } } },
								orderBy: { post: { rawTitle: 'asc' } },
								take: SHOWN_USED_IN,
							},
							_count: { select: { usedIn: { where: { post: articleMatches(query) } } } },
						}
					: { description },
				...page,
			})
		: [];

	const [articles, content] = await Promise.all([rawArticles, rawContent]);

	/** @type {QueryResult[]} */
	const results = [
		...articles.map(({ outRelations, ...post }) => {
			const isNSFW = outRelations.length > 0;
			const result = { ...post, isNSFW, html: isNSFW ? null : post.html };

			return isContentTitle(post.title)
				? { ...result, type: /** @type {const} */ ('description') }
				: result;
		}),
		// Prisma types the rows wrongly when `include` is one of two objects.
		.../** @type {Array<Parameters<typeof contentEntry>[0]>} */ (
			/** @type {unknown} */ (content)
		).map(contentEntry),
	];

	for (let index = 0; index < results.length; index++) {
		const result = results[index];
		const { text } = result.html || {};
		if (result.html && text) {
			result.html.text = toSnippet(text);
		}
	}

	sortResults(results, orderBy);

	// The rest come after the last one kept, on the next page.
	return results.slice(0, SEARCH_PAGE_SIZE);
};

/**
 * An empty query lists everything.
 * @param {string} query
 * @param {string[]} types
 * @param {{ orderBy?: import('$lib/constants/search').SearchOrder, contentTypes?: string[], after?: import('$lib/api/search/cursor').SearchCursor | null }} [options]
 * @returns {Promise<{ results: QueryResult[] }>}
 */
export const _getSearch = async (query, types = [], options) => {
	const { orderBy = DEFAULT_SEARCH_ORDER, contentTypes = [], after = null } = options || {};

	if (orderBy !== 'relevance' || !query) {
		const dateOrder = orderBy === 'asc' ? 'asc' : 'desc';
		const results = await findPage(query, types, {
			contentTypes,
			orderBy: dateOrder,
			pageStart: rowsAfter(dateOrder, after),
		});

		return { results };
	}

	const contentRanks = getContentRanks(query);
	const firstRank = after?.rank ?? 0;

	const ranks = await Promise.all(
		getArticleRanks(query).map(async (articleRank, rank) => {
			if (rank < firstRank) {
				return [];
			}

			const results = await findPage(query, types, {
				contentTypes,
				orderBy: 'desc',
				pageStart: rank === firstRank ? rowsAfter('desc', after) : {},
				articleRank,
				contentRank: contentRanks[rank],
			});

			return results.map((result) => ({ ...result, rank }));
		})
	);

	return { results: ranks.flat().slice(0, SEARCH_PAGE_SIZE) };
};

/**
 * @param {URL} url
 */
export const _parseSearchParamsForSearch = (url) => {
	const rawQuery = url.searchParams.get('query') || '';
	const rawType = url.searchParams.getAll('type') || [];
	const rawContentType = url.searchParams.getAll('contenttype') || [];

	const query = rawQuery.trim();
	const types = rawType.map((t) => t.trim()).filter(Boolean);
	const contentTypes = rawContentType.map((t) => t.trim()).filter(Boolean);
	const after = parseCursor(url.searchParams.get('after'));
	const orderBy = getSearchOrder(url.searchParams.get('order'));

	return { query, types, options: { contentTypes, orderBy, after } };
};

export async function GET({ url }) {
	const { query, types, options } = _parseSearchParamsForSearch(url);

	const res = await _getSearch(query, types, options);

	return json(res.results);
}
