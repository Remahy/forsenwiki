export const SEARCH_PAGE_SIZE = 50;

/** @typedef {'relevance' | 'desc' | 'asc'} SearchOrder */

/** @type {SearchOrder} */
export const DEFAULT_SEARCH_ORDER = 'relevance';

/** @type {Array<{ value: SearchOrder, label: string }>} */
export const SEARCH_ORDERS = [
	{ value: 'relevance', label: 'Best match' },
	{ value: 'desc', label: 'Newest first' },
	{ value: 'asc', label: 'Oldest first' },
];

/**
 * @param {string | null | undefined} value
 * @returns {SearchOrder}
 */
export const getSearchOrder = (value) =>
	SEARCH_ORDERS.find((order) => order.value === value?.toLowerCase())?.value ??
	DEFAULT_SEARCH_ORDER;
