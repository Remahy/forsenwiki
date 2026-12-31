import { compareVersions, readVersion, renderRows } from '#lib/worker/toHTML/index.js';
import toHTML from '#lib/worker/toHTML/index.js';
import { yPostUpdatesV2ToBase64 } from '#lib/y/utils.js';
import { readDiffPage, writeDiffPages } from '#lib/db/cache/diffPages.js';
import { readVersionState, writeVersionState } from '#lib/db/cache/versionState.js';
import { PX_WIDTHS_SINCE } from '#lib/constants/table.js';

import { attributeBlocks } from './attribution';
import {
	ATTRIBUTION_BUDGET,
	COMPARE_BUDGET,
	LARGE_ARTICLE_BLOCKS,
	PAGE_ROWS,
	VERSION_CACHE_BYTES,
} from './constants';

/**
 * @typedef {import('#lib/worker/toHTML/index.js').Version} Version
 * @typedef {'split' | 'combined'} DiffView
 * @typedef {import('#lib/db/cache/diffPages.js').DiffPage} DiffPage
 * @typedef {{ view?: DiffView, html?: boolean }} PageOptions Articles are shown combined when view is left empty.
 * @typedef {import('#lib/worker/toHTML/index.js').ToHTMLResult} ToHTMLResult
 * @typedef {{ id: string, content: string, createdTimestamp: Date, metadata: { userId: string } }} VersionRow
 */

/** @type {Map<string, Version>} */
const cache = new Map();
/** @type {Map<string, Promise<Version>>} */
const pendingReads = new Map();
let cachedBytes = 0;

/**
 * @param {Version} version
 */
const getByteLength = (version) => version.json.length + (version.article?.html.length ?? 0);

/**
 * @param {string} id
 * @param {Version} version
 */
const cacheVersion = (id, version) => {
	const cachedVersion = cache.get(id);

	if (cachedVersion?.article && !version.article) {
		version = { ...version, article: cachedVersion.article };
	}

	if (cachedVersion) {
		cachedBytes -= getByteLength(cachedVersion);
		cache.delete(id);
	}

	cache.set(id, version);
	cachedBytes += getByteLength(version);

	for (const [oldest, entry] of cache) {
		if (cachedBytes <= VERSION_CACHE_BYTES || oldest === id) {
			break;
		}

		cache.delete(oldest);
		cachedBytes -= getByteLength(entry);
	}

	return version;
};

/**
 * @param {unknown} error
 */
const reportCacheError = (error) => console.error('Diff cache:', error);

/** @type {Map<string, Promise<void>>} */
const pendingStores = new Map();

/**
 * @param {string} id
 * @param {Version} version
 */
const storeVersion = (id, version) => {
	const pending = writeVersionState(id, version)
		.catch(reportCacheError)
		.finally(() => {
			if (pendingStores.get(id) === pending) {
				pendingStores.delete(id);
			}
		});

	pendingStores.set(id, pending);
};

/**
 * @param {string} id
 * @returns {Promise<Version | undefined>}
 */
const readStoredVersion = async (id) => {
	await pendingStores.get(id);

	const state = await readVersionState(id).catch(reportCacheError);

	return state ?? undefined;
};

/**
 * @param {VersionRow[]} rows
 * @returns {string} A base64 V2 update.
 */
const getState = (rows) => (rows.length === 1 ? rows[0].content : yPostUpdatesV2ToBase64(rows));

/**
 * @param {VersionRow[]} rows
 * @param {number} index
 * @param {{ html?: boolean }} [options]
 * @returns {Promise<Version>}
 */
export const getVersion = async (rows, index, { html = false } = {}) => {
	const { id, createdTimestamp } = rows[index];
	const cachedVersion = cache.get(id) ?? (await readStoredVersion(id));

	if (cachedVersion && (cachedVersion.article || !html)) {
		return cacheVersion(id, cachedVersion);
	}

	if (cachedVersion) {
		const version = {
			...cachedVersion,
			article: await toHTML({ config: 'article', content: cachedVersion.json }),
		};

		storeVersion(id, version);

		return cacheVersion(id, version);
	}

	const key = `${id}:${html}`;
	const pending =
		pendingReads.get(key) ??
		readVersion({
			update: getState(rows.slice(0, index + 1)),
			html,
			hasPercentWidths: createdTimestamp < PX_WIDTHS_SINCE,
		})
			.then((version) => {
				storeVersion(id, version);

				return cacheVersion(id, version);
			})
			.finally(() => pendingReads.delete(key));

	pendingReads.set(key, pending);

	return pending;
};

/**
 * @param {VersionRow[]} rows
 * @param {number} olderIndex
 * @param {number} newerIndex
 * @param {number} deadline
 */
const attribute = async (rows, olderIndex, newerIndex, deadline) => {
	const getAuthor = (/** @type {number} */ index) => ({
		by: rows[index].metadata.userId,
		at: rows[index].createdTimestamp.getTime(),
	});

	if (newerIndex - olderIndex === 1) {
		return { author: getAuthor(newerIndex) };
	}

	const versions = [];

	for (let index = olderIndex; index <= newerIndex; index++) {
		if (performance.now() > deadline && !cache.has(rows[index].id)) {
			return {};
		}

		const version = await getVersion(rows, index);

		versions.push({ blocks: version.blocks, ...getAuthor(index) });
	}

	return attributeBlocks(versions);
};

/**
 * @param {number} rows
 */
const getPageCount = (rows) => Math.max(1, Math.ceil(rows / PAGE_ROWS));

/** @type {Map<string, Promise<DiffPage[]>>} */
const pendingComparisons = new Map();
/** @type {Map<string, Promise<void>>} */
const pendingWrites = new Map();

/**
 * @param {VersionRow[]} rows
 * @param {number} olderIndex
 * @param {number} newerIndex
 * @param {PageOptions} options
 * @returns {Promise<DiffPage[]>}
 */
const compare = async (rows, olderIndex, newerIndex, { view: requestedView, html }) => {
	const startTime = performance.now();

	const [older, newer] = await Promise.all([
		getVersion(rows, olderIndex),
		getVersion(rows, newerIndex, { html }),
	]);

	const attribution = await attribute(rows, olderIndex, newerIndex, startTime + ATTRIBUTION_BUDGET);

	const isLarge = Math.max(older.blocks.length, newer.blocks.length) >= LARGE_ARTICLE_BLOCKS;
	const view = requestedView ?? (isLarge ? 'combined' : 'split');

	const { rows: changedRows, isPartial } = await compareVersions({
		older: older.json,
		newer: newer.json,
		view,
		timeout: COMPARE_BUDGET,
		...attribution,
	});

	const count = getPageCount(changedRows.length);

	return Array.from({ length: count }, (_, page) => ({
		view,
		rows: changedRows.slice(page * PAGE_ROWS, (page + 1) * PAGE_ROWS),
		pages: count,
		total: changedRows.length,
		isPartial,
		isAttributed: Object.keys(attribution).length > 0,
	}));
};

/**
 * @param {VersionRow[]} rows
 * @param {number} olderIndex
 * @param {number} newerIndex
 * @param {number} page
 * @param {PageOptions} [options]
 * @returns {Promise<DiffPage>}
 */
const getPage = async (rows, olderIndex, newerIndex, page, options = {}) => {
	const { view } = options;
	const olderId = rows[olderIndex].id;
	const newerId = rows[newerIndex].id;
	const key = `${olderId}:${newerId}`;

	await pendingWrites.get(key);

	const cachedPage = await readDiffPage(olderId, newerId, page).catch(reportCacheError);

	if (
		cachedPage &&
		cachedPage.pages === getPageCount(cachedPage.total) &&
		(!view || cachedPage.view === view) &&
		(page > 0 || cachedPage.isAttributed)
	) {
		return cachedPage;
	}

	const pending =
		pendingComparisons.get(key) ??
		compare(rows, olderIndex, newerIndex, options)
			.then((pages) => {
				pendingWrites.set(
					key,
					writeDiffPages(olderId, newerId, pages)
						.catch(reportCacheError)
						.finally(() => pendingWrites.delete(key))
				);

				return pages;
			})
			.finally(() => pendingComparisons.delete(key));

	pendingComparisons.set(key, pending);

	const pages = await pending;

	return pages[page] ?? { ...pages[0], rows: [] };
};

/**
 * @param {DiffPage} diff
 * @param {number} page
 */
const renderPage = async (diff, page) => ({
	changes: await renderRows({ rows: diff.rows }),
	page,
	pages: diff.pages,
	total: diff.total,
	view: diff.view,
	isPartial: diff.isPartial,
	isAttributed: diff.isAttributed,
});

/**
 * A later page of the changed blocks of {@link diffVersions}.
 * @param {VersionRow[]} rows
 * @param {number} olderIndex
 * @param {number} newerIndex
 * @param {number} page
 */
export const diffPage = async (rows, olderIndex, newerIndex, page) =>
	renderPage(await getPage(rows, olderIndex, newerIndex, page), page);

/**
 * @param {VersionRow[]} rows
 * @param {number} olderIndex
 * @param {number} newerIndex
 * @param {{ article?: ToHTMLResult | null, view?: DiffView }} [options]
 */
export const diffVersions = async (rows, olderIndex, newerIndex, options = {}) => {
	const diff = await getPage(rows, olderIndex, newerIndex, 0, {
		view: options.view,
		html: !options.article,
	});

	const [page, article] = await Promise.all([
		renderPage(diff, 0),
		options.article ??
			getVersion(rows, newerIndex, { html: true }).then((version) => version.article),
	]);

	return { ...page, article: /** @type {ToHTMLResult} */ (article) };
};
