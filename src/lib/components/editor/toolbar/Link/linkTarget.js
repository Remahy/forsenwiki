import { getLinkedTitle } from '#lib/api/search/index.js';
import { CONTENT_PATH, WIKI_PATH } from '#lib/constants/constants.js';
import { getContentTitle, getPostPath } from '#lib/utils/contentTitle.js';

/**
 * @typedef {{ url: string, isInternal: boolean, internalId: string | null, rawTitle: string | null, title: string | null }} LinkTarget
 */

// Internal links are bare paths, which URL can only parse against an origin.
const BASE = 'https://example.com';

/**
 * @param {string} url
 * @returns {LinkTarget}
 */
export const getExternalTarget = (url) => ({
	url,
	isInternal: false,
	internalId: null,
	rawTitle: null,
	title: null,
});

/**
 * @param {import('#lib/api/search/index.js').SearchResult} result
 * @returns {LinkTarget}
 */
export const getResultTarget = (result) => {
	const title = getLinkedTitle(result);

	return {
		url: getPostPath(title),
		isInternal: true,
		internalId: result.id,
		rawTitle: result.rawTitle,
		title,
	};
};

/**
 * @param {{ url: string, isInternal: boolean, internalId: string | null | undefined }} link
 * @returns {LinkTarget | null}
 */
export const getLinkTarget = ({ url, isInternal, internalId }) => {
	if (!url) {
		return null;
	}

	if (!isInternal) {
		return getExternalTarget(url);
	}

	const { pathname } = new URL(url, BASE);
	const title = pathname.startsWith(CONTENT_PATH)
		? getContentTitle(pathname.slice(CONTENT_PATH.length))
		: pathname.slice(WIKI_PATH.length);

	return { url: pathname, isInternal, internalId: internalId ?? null, rawTitle: null, title };
};

/**
 * @param {{ url: string, isInternal: boolean, internalId: string | null | undefined }} link
 */
export const getLinkQuery = ({ url, isInternal, internalId }) => {
	if (!url || !isInternal) {
		return url ?? '';
	}

	const { pathname } = new URL(url, BASE);
	if (pathname.startsWith(WIKI_PATH)) {
		return decodeURIComponent(pathname.slice(WIKI_PATH.length)).replace(/_/g, ' ');
	}

	return internalId ?? '';
};

/** @param {string} url */
export const getSection = (url) => (url ? new URL(url, BASE).hash.slice(1) : '');

/**
 * @param {LinkTarget} target
 * @param {string} section
 */
export const getTargetUrl = (target, section) => {
	if (!target.isInternal || !section) {
		return target.url;
	}

	const url = new URL(target.url, BASE);
	url.hash = section;

	return url.pathname + url.hash;
};
