import { page } from '$app/state';
import { searchKappaWikiRequest, searchRequest } from '#lib/api/search/index.js';
import { SEARCH_PAGE_SIZE } from '#lib/constants/search.js';

/**
 * @typedef {import('#lib/api/search/index.js').SearchResult} SearchResult
 * @typedef {{ query: string, types: string[], contentTypes?: string[], orderBy?: import('#lib/constants/search.js').SearchOrder }} SearchParams
 * @typedef {{ results: SearchResult[], next: any }} SearchPage `next` is where the next page starts, null on the last page.
 */

/**
 * @param {SearchParams} params
 * @param {AbortSignal} signal
 * @param {SearchResult} [after]
 * @returns {Promise<SearchPage>}
 */
const getWikiPage = async ({ query, types, contentTypes, orderBy }, signal, after) => {
	const res = await searchRequest(query, types, { contentTypes, orderBy, after, signal });

	if (!res.ok) {
		throw new Error(`Search failed: ${res.status}`);
	}

	const results = await res.json();

	return { results, next: results.length === SEARCH_PAGE_SIZE ? results.at(-1) : null };
};

/**
 * @param {SearchParams} params
 * @param {AbortSignal} signal
 * @param {string} [after]
 * @returns {Promise<SearchPage>}
 */
const getKappaWikiPage = async ({ query, contentTypes, orderBy }, signal, after) => {
	const res = await searchKappaWikiRequest(query, { contentTypes, orderBy, after, signal });

	if (!res.ok) {
		throw new Error(`Search failed: ${res.status}`);
	}

	return res.json();
};

/**
 * @param {() => SearchParams | null} getParams
 * @param {{ delay?: number, getPage?: (params: SearchParams, signal: AbortSignal, after?: any) => Promise<SearchPage> }} [options]
 */
export function createPagedSearch(getParams, { delay = 250, getPage = getWikiPage } = {}) {
	/** @type {SearchResult[]} */
	let results = $state([]);
	let isSearching = $state(false);
	let isLoadingMore = $state(false);
	/** @type {any} */
	let next = $state.raw(null);
	let error = $state('');

	/** @type {{ params: SearchParams, controller: AbortController } | null} */
	let current = null;

	$effect(() => {
		const params = getParams();
		const controller = new AbortController();

		current = params && { params: $state.snapshot(params), controller };
		error = '';
		isLoadingMore = false;

		if (!params) {
			results = [];
			next = null;
			isSearching = false;
			return;
		}

		isSearching = true;

		const timer = setTimeout(async () => {
			try {
				const found = await getPage(params, controller.signal);

				if (!controller.signal.aborted) {
					results = found.results;
					next = found.next;
				}
			} catch (err) {
				if (controller.signal.aborted) {
					return;
				}

				console.error(err);
				error = 'Search returned an error.';
			} finally {
				if (!controller.signal.aborted) {
					isSearching = false;
				}
			}
		}, delay);

		return () => {
			clearTimeout(timer);
			controller.abort();
		};
	});

	const loadMore = async () => {
		if (!current || !next || isSearching || isLoadingMore) {
			return;
		}

		const { params, controller } = current;
		isLoadingMore = true;

		try {
			const found = await getPage(params, controller.signal, next);

			if (!controller.signal.aborted) {
				results = [...results, ...found.results];
				next = found.next;
			}
		} catch (err) {
			if (controller.signal.aborted) {
				return;
			}

			console.error(err);
			error = 'Loading more results failed.';
		} finally {
			if (!controller.signal.aborted) {
				isLoadingMore = false;
			}
		}
	};

	return {
		get results() {
			return results;
		},
		get isSearching() {
			return isSearching;
		},
		get isLoadingMore() {
			return isLoadingMore;
		},
		get hasMore() {
			return next !== null;
		},
		get error() {
			return error;
		},
		loadMore,
	};
}

/** @param {() => SearchParams | null} getParams */
export function createKappaWikiSearch(getParams) {
	let isShown = $state(false);

	const search = createPagedSearch(() => (isShown ? getParams() : null), {
		getPage: getKappaWikiPage,
	});

	return {
		search,
		get isAvailable() {
			return page.data.hasKappaWikiSearch;
		},
		get isShown() {
			return isShown;
		},
		set isShown(value) {
			isShown = value;
		},
	};
}
