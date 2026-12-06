// TODO: Remove once no drafts of releases before @lexical/y/offline are around anymore.
import * as Y from '@y/y';
import { createYDoc } from '@lexical/y';
import * as idb from 'lib0/indexeddb';

import { hasLegacyData } from './utils';

// Where a Yjs 13 draft was kept until the server converted it.
const LEGACY_DRAFT_KEY = 'legacyDraft';

/**
 * @param {string} name
 */
const exists = async (name) => {
	const { indexedDB } = globalThis;

	if (typeof indexedDB.databases !== 'function') {
		return true;
	}

	return (await indexedDB.databases()).some((database) => database.name === name);
};

/**
 * @param {string} name
 */
const read = async (name) => {
	const db = await idb.openDB(name, (db) =>
		idb.createStores(db, [['updates', { autoIncrement: true }], ['custom']])
	);

	try {
		const [updates, custom] = idb.transact(db, ['updates', 'custom'], 'readonly');
		const [rows, stashed] = await Promise.all([
			idb.getAll(updates),
			idb.get(custom, LEGACY_DRAFT_KEY),
		]);

		return {
			rows: /** @type {Uint8Array[]} */ (rows),
			stashed: /** @type {Uint8Array | undefined} */ (/** @type {unknown} */ (stashed)),
		};
	} finally {
		db.close();
	}
};

/**
 * @param {string} name
 * @returns {Promise<{ update: Uint8Array | null, isLegacy: boolean } | null>} `update` is V1.
 */
export async function readOldDraft(name) {
	if (!(await exists(name))) {
		return null;
	}

	const { rows, stashed } = await read(name);

	if (!rows.length) {
		return { update: null, isLegacy: Boolean(stashed) };
	}

	const update = Y.mergeUpdates(/** @type {any} */ (rows));
	const doc = createYDoc(update);

	try {
		return hasLegacyData(doc)
			? { update: null, isLegacy: true }
			: { update, isLegacy: Boolean(stashed) };
	} finally {
		doc.destroy();
	}
}

/**
 * @param {string} name
 */
export const deleteOldDraft = (name) => idb.deleteDB(name);
