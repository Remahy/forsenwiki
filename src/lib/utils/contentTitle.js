import { CONTENT_PATH, CONTENT_TITLE_PREFIX, WIKI_PATH } from '$lib/constants/constants';

/** @param {string} contentId */
export const getContentTitle = (contentId) => `${CONTENT_TITLE_PREFIX}${contentId}`;

/**
 * @param {string} title
 * @returns {string | null}
 */
export const getContentIdFromTitle = (title) =>
	title.toLowerCase().startsWith(CONTENT_TITLE_PREFIX)
		? title.slice(CONTENT_TITLE_PREFIX.length) || null
		: null;

/** @param {string} title */
export const isContentTitle = (title) => getContentIdFromTitle(title) !== null;

/**
 * A content's description is read on the content's page.
 * @param {string} title
 */
export const getPostPath = (title) => {
	const contentId = getContentIdFromTitle(title);

	return contentId ? `${CONTENT_PATH}${contentId}` : `${WIKI_PATH}${title}`;
};
