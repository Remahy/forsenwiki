import { getSearchOrder } from '#lib/constants/search.js';

/**
 * @param {{ searchParams: Pick<URLSearchParams, 'get' | 'getAll'> }} url
 */
export const parseSearchURL = (url) => {
	const query = url.searchParams.get('query') || '';
	const types = url.searchParams.getAll('type') || [];
	const orderBy = getSearchOrder(url.searchParams.get('order'));

	/** @type {string[]} */
	let contentTypes = [];
	if (types.includes('content') || types.includes('') || !types.length) {
		const ct = url.searchParams.getAll('contenttype') || [];
		contentTypes = ct;
	}

	return { query, types, options: { contentTypes, orderBy } };
};
