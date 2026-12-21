import { searchRequest } from '$lib/api/search';
import { SEARCH_PAGE_SIZE } from '$lib/constants/search';

/**
 * @typedef {import('$lib/api/search').SearchResult} SearchResult
 * @typedef {{ query: string, types: string[], contentTypes?: string[], orderBy?: import('$lib/constants/search').SearchOrder }} SearchParams
 */

/**
 * @param {() => SearchParams | null} getParams
 * @param {{ delay?: number }} [options]
 */
export function createPagedSearch(getParams, { delay = 250 } = {}) {
	/** @type {SearchResult[]} */
	let results = $state([]);
	let isSearching = $state(false);
	let isLoadingMore = $state(false);
	let hasMore = $state(false);
	let error = $state('');

	/** @type {{ params: SearchParams, controller: AbortController } | null} */
	let current = null;

	/**
	 * @param {SearchParams} params
	 * @param {AbortSignal} signal
	 * @param {SearchResult} [after]
	 * @returns {Promise<SearchResult[]>}
	 */
	const fetchPage = async ({ query, types, contentTypes, orderBy }, signal, after) => {
		const res = await searchRequest(query, types, { contentTypes, orderBy, after, signal });

		if (!res.ok) {
			throw new Error(`Search failed: ${res.status}`);
		}

		return res.json();
	};

	$effect(() => {
		const params = getParams();
		const controller = new AbortController();

		current = params && { params: $state.snapshot(params), controller };
		error = '';
		isLoadingMore = false;

		if (!params) {
			results = [];
			hasMore = false;
			isSearching = false;
			return;
		}

		isSearching = true;

		const timer = setTimeout(async () => {
			try {
				const page = await fetchPage(params, controller.signal);

				if (!controller.signal.aborted) {
					results = page;
					hasMore = page.length === SEARCH_PAGE_SIZE;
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
		if (!current || !hasMore || isSearching || isLoadingMore) {
			return;
		}

		const { params, controller } = current;
		isLoadingMore = true;

		try {
			const page = await fetchPage(params, controller.signal, results.at(-1));

			if (!controller.signal.aborted) {
				results = [...results, ...page];
				hasMore = page.length === SEARCH_PAGE_SIZE;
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
			return hasMore;
		},
		get error() {
			return error;
		},
		loadMore,
	};
}
