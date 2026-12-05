// TODO: Remove once no drafts of releases before @lexical/y/offline are around anymore.
import * as Y from '@y/y';
import { createYDoc } from '@lexical/y';
import * as idb from 'lib0/indexeddb';

import { LEGACY_DRAFT_KEY, migrateLegacyDraft } from './legacyDraft';
import { convertUpdateFormatV2ToV1, encodeYDocToUpdateV2, hasLegacyData } from './utils';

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
 * @param {string | null} title
 * @returns {Promise<{ update: Uint8Array | null, legacyFailed: boolean } | null>} A V1 update or null when there is no such draft.
 */
export async function readOldDraft(name, title) {
	if (!(await exists(name))) {
		return null;
	}

	const { rows, stashed } = await read(name);
	/** @type {Uint8Array[]} */
	const updates = [];
	let legacy = stashed ?? null;

	if (rows.length) {
		const doc = createYDoc(Y.mergeUpdates(/** @type {any} */ (rows)));

		try {
			if (hasLegacyData(doc)) {
				legacy = encodeYDocToUpdateV2(doc);
			} else {
				updates.push(...rows);
			}
		} finally {
			doc.destroy();
		}
	}

	let legacyFailed = false;

	if (legacy) {
		try {
			const migrated = await migrateLegacyDraft(title, legacy);

			if (migrated) {
				updates.push(convertUpdateFormatV2ToV1(migrated));
			}
		} catch (err) {
			console.error(err);
			legacyFailed = true;
		}
	}

	return {
		update: updates.length ? Y.mergeUpdates(/** @type {any} */ (updates)) : null,
		legacyFailed,
	};
}

/**
 * @param {string} name
 */
export const deleteOldDraft = (name) => idb.deleteDB(name);
