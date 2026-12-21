import isUrl from 'is-url';

/**
 * @param {string} query
 */
export const getExternalUrl = (query) =>
	/^https?:\/\//i.test(query) && isUrl(query) ? query : null;
