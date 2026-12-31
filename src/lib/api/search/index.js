import { STATIC_DOMAIN } from '#lib/environment/environment.js';
import { getContentTitle, getPostPath } from '#lib/utils/contentTitle.js';
import { toCursor } from './cursor';

const headers = new Headers({ 'content-type': 'application/json' });

/** @typedef {{ type?: 'content' | 'description', title: string, rawTitle: string, fileType?: import('#lib/s3/limits.js').MimetypeType, contentType?: string | null, createdTimestamp: string, id: string, isNSFW?: boolean, rank?: number, html?: { text: string | null, image: string | null } | null, usedIn?: { articles: Array<{ title: string, rawTitle: string }>, total: number }, wikis?: string[] }} SearchResult */

/** @param {SearchResult} result */
export const getResultLink = (result) =>
	// Files of other wikis have no page here.
	result.wikis ? `${STATIC_DOMAIN}/${result.title}` : getPostPath(getLinkedTitle(result));

/** @param {SearchResult} result */
export const getLinkedTitle = (result) =>
	result.type === 'content' ? getContentTitle(result.id) : result.title;

/**
 * @param {string} query
 * @param {string[]} [types]
 * @param {{ contentTypes?: string[], orderBy?: import('#lib/constants/search.js').SearchOrder, after?: { rank?: number, createdTimestamp: Date | string, id: string }, signal?: AbortSignal } } [options]
 */
export const searchRequest = async (query, types = [], options) => {
	const { contentTypes = [], orderBy, after, signal = null } = options || {};

	const searchParams = new URLSearchParams();

	if (query) {
		searchParams.append('query', query);
	}

	for (let index = 0; index < types.length; index++) {
		const type = types[index];
		searchParams.append('type', type);
	}

	for (let index = 0; index < contentTypes.length; index++) {
		const type = contentTypes[index];
		searchParams.append('contenttype', type);
	}

	if (orderBy) {
		searchParams.append('order', orderBy);
	}

	if (after) {
		searchParams.append('after', toCursor(after));
	}

	return fetch(`/api/search?${searchParams.toString()}`, {
		signal,
		method: 'GET',
		headers,
	});
};

/**
 * @param {string} query
 * @param {{ contentTypes?: string[], orderBy?: import('#lib/constants/search.js').SearchOrder, after?: string, signal?: AbortSignal }} [options]
 */
export const searchKappaWikiRequest = (query, options) => {
	const { contentTypes = [], orderBy, after, signal = null } = options || {};

	const searchParams = new URLSearchParams([
		['query', query],
		...contentTypes.map((type) => ['contenttype', type]),
		...(orderBy ? [['order', orderBy]] : []),
		...(after ? [['after', after]] : []),
	]);

	return fetch(`/api/search/kappawiki?${searchParams.toString()}`, { signal, headers });
};
