import * as idb from 'lib0/indexeddb';

/**
 * @typedef {{ baseAt: number | null, base: Uint8Array, yours: Uint8Array, theirs: Uint8Array }} BeforeMerge
 *   V1 updates of a draft before its first merge with a newer save.
 */

export const BEFORE_MERGE_DATABASE = 'draftsBeforeMerge';

const STORE = 'drafts';

/**
 * @template T
 * @param {'readonly' | 'readwrite'} access
 * @param {(store: IDBObjectStore) => Promise<T>} use
 */
const withStore = async (access, use) => {
	const db = await idb.openDB(BEFORE_MERGE_DATABASE, (db) => idb.createStores(db, [[STORE]]));

	try {
		const [store] = idb.transact(db, [STORE], access);

		return await use(store);
	} finally {
		db.close();
	}
};

/**
 * @param {string} key
 * @returns {Promise<BeforeMerge | null>}
 */
export const readBeforeMerge = (key) =>
	withStore('readonly', async (store) => {
		const kept = /** @type {BeforeMerge | undefined} */ (
			/** @type {unknown} */ (await idb.get(store, key))
		);

		return kept ?? null;
	});

/**
 * @param {string} key
 * @param {BeforeMerge} kept
 */
export const writeBeforeMerge = (key, kept) =>
	withStore('readwrite', (store) => idb.put(store, /** @type {any} */ (kept), key));

/**
 * @param {string} key
 */
export const deleteBeforeMerge = (key) => withStore('readwrite', (store) => idb.del(store, key));
