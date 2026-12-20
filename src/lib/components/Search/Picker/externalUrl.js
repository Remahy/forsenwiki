import isUrl from 'is-url';
import { sanitizeUrl } from '$lib/components/editor/utils/sanitizeUrl';

/**
 * @param {string} query
 */
export const getExternalUrl = (query) => {
	const candidate = /^www\./i.test(query) ? `https://${query}` : query;
	const url = sanitizeUrl(candidate);

	return isUrl(url) ? url : null;
};
