import * as Y from '@y/y';
import { createYDoc, DEFAULT_ROOT_NAME } from '@lexical/y';
import { loadYOffline } from '@lexical/y/offline';
import { base64ToUint8Array } from 'uint8array-extras';

import { keepBeforeMerge, mergeNewerSave, readConflicts } from './conflicts';
import { DRAFT_EPOCH, openDrafts } from './drafts';
import { migrateLayout } from './layout';
import { deleteOldDraft, readOldDraft } from './oldDraft';
import { convertUpdateFormatV2ToV1, containsUpdate, hasSharedContent } from './utils';

/**
 * Only `createYDoc` integrates all stored bytes (yjs/yjs#824).
 * @param {Uint8Array[]} updatesV1
 */
const load = (updatesV1) =>
	createYDoc(updatesV1.length ? Y.mergeUpdates(/** @type {any} */ (updatesV1)) : null);

/**
 * @param {string} base64V2
 */
const fromServer = (base64V2) => convertUpdateFormatV2ToV1(base64ToUint8Array(base64V2));

/**
 * @param {import('./drafts').DraftStore} store
 * @param {string} key
 * @param {Uint8Array | null} server
 */
const moveOldDraft = async (store, key, server) => {
	const old = await readOldDraft(key);

	if (!old) {
		return { isLegacy: false, unstored: null, error: null };
	}

	const update = old.update && !(server && containsUpdate(server, old.update)) ? old.update : null;

	if (update) {
		const slot = store.slot(key, DRAFT_EPOCH);
		const appended = await slot.append(update);

		slot.close();

		if (!appended.ok) {
			return { isLegacy: old.isLegacy, unstored: update, error: appended.error };
		}
	}

	if (!old.isLegacy) {
		await deleteOldDraft(key);
	}

	return { isLegacy: old.isLegacy, unstored: null, error: null };
};

/**
 * @param {Uint8Array[]} draft
 */
const hasContent = (draft) => {
	const doc = load(draft);

	try {
		return hasSharedContent(doc, DEFAULT_ROOT_NAME);
	} finally {
		doc.destroy();
	}
};

/**
 * @typedef {{ id: string, update: string | null, initialUpdate?: string | null }} OpenArticleDocOptions
 * @typedef {Awaited<ReturnType<typeof openArticleDoc>>} ArticleDoc
 */

/**
 * @param {OpenArticleDocOptions} options
 */
export async function openArticleDoc({ id, update, initialUpdate = null }) {
	const server = update ? fromServer(update) : null;
	const opened = await openDrafts();
	const store = opened.ok ? opened.value : null;
	/** @type {import('./drafts').DraftError | null} */
	let error = opened.ok ? null : opened.error;

	const moved = store
		? await moveOldDraft(store, id, server)
		: { isLegacy: false, unstored: null, error: null };

	error ??= moved.error;

	const loading = store ? await loadYOffline({ store, key: id, epoch: DRAFT_EPOCH }) : null;
	const loaded = loading?.ok ? loading.value : null;

	if (loading && !loading.ok) {
		error = loading.error;
	}

	const salvaged =
		loading && !loading.ok && loading.error.code === 'corrupt' && loading.error.where === 'slot'
			? loading.error.salvage.state
			: null;

	/** @type {Uint8Array[]} */
	const updates = [loaded?.state, salvaged, moved.unstored].filter((state) => state != null);
	const hasDraft = Boolean(loaded?.hasUnsyncedEdits || salvaged || moved.unstored);

	/** @type {import('./beforeMerge').BeforeMerge | null} */
	let beforeMerge = null;

	try {
		beforeMerge = await keepBeforeMerge(id, loaded, server);
	} catch (err) {
		console.error(err);
	}

	let latestSave = server;

	if (server) {
		updates.push(server);
	} else if (initialUpdate && !hasContent(updates)) {
		updates.push(fromServer(initialUpdate));
	}

	let doc = load(updates);

	/** @type {Uint8Array | null} */
	let migration = null;

	try {
		migration = migrateLayout(Y.mergeUpdates(/** @type {any} */ (updates)), doc);
	} catch (err) {
		console.error(err);
	}

	if (migration) {
		doc.destroy();
		updates.push(migration);
		doc = load(updates);
	}

	return {
		doc,
		/** @type {import('./drafts').Draft} */
		draft: { key: id, store: loading?.ok ? store : null, loaded, hasDraft },
		draftError: error,
		hasLegacyDraft: moved.isLegacy,
		readConflicts: (/** @type {import('lexical').LexicalEditor} */ editor) =>
			readConflicts(id, beforeMerge, editor),
		/**
		 * @param {import('lexical').LexicalEditor} editor
		 * @param {string} update
		 * @param {number | null} baseAt
		 */
		mergeNewerSave: async (editor, update, baseAt) => {
			const theirs = fromServer(update);
			const merged = await mergeNewerSave({
				key: id,
				doc,
				editor,
				base: latestSave,
				theirs,
				baseAt,
			});

			if (merged) {
				beforeMerge = merged.beforeMerge;
				latestSave = theirs;
			}

			return merged && { conflicts: merged.conflicts };
		},
		destroy: () => doc.destroy(),
	};
}
