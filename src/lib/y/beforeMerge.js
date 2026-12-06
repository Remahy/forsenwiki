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
const useStore = async (access, use) => {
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
	useStore('readonly', async (store) => {
		const record = /** @type {BeforeMerge | undefined} */ (
			/** @type {unknown} */ (await idb.get(store, key))
		);

		return record ?? null;
	});

/**
 * @param {string} key
 * @param {BeforeMerge} record
 */
export const writeBeforeMerge = (key, record) =>
	useStore('readwrite', (store) => idb.put(store, /** @type {any} */ (record), key));

/**
 * @param {string} key
 */
export const deleteBeforeMerge = (key) => useStore('readwrite', (store) => idb.del(store, key));
