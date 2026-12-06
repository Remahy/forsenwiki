import { attachYOfflineSession, openYOfflineStore } from '@lexical/y/offline';

import { deleteBeforeMerge } from './beforeMerge';

/**
 * @typedef {import('@lexical/y/offline').YOfflineError} DraftError
 * @typedef {import('@lexical/y/offline').YOfflineStore} DraftStore
 * @typedef {import('@lexical/y/offline').YOfflineLoaded} LoadedDraft
 * @typedef {{ key: string, store: DraftStore | null, loaded: LoadedDraft | null, hasDraft: boolean }} Draft
 * @typedef {ReturnType<typeof attachDraft>} AttachedDraft
 */

export const DRAFTS_DATABASE = 'drafts';

export const DRAFT_EPOCH = '1';

/** @type {ReturnType<typeof openYOfflineStore> | null} */
let opening = null;

export const openDrafts = () =>
	(opening ??= openYOfflineStore({
		idb: { indexedDB: globalThis.indexedDB, IDBKeyRange: globalThis.IDBKeyRange },
		databaseName: DRAFTS_DATABASE,
	}).then((opened) => {
		if (!opened.ok) {
			opening = null;
		}

		return opened;
	}));

/**
 * @param {Draft} draft
 * @param {import('@lexical/y').YCollabBinding} collab
 * @param {(error: DraftError) => void} onError
 */
export function attachDraft(draft, collab, onError) {
	let baseAt = draft.loaded?.base ? draft.loaded.baseAt : null;
	let clock = Date.now;

	const session = attachYOfflineSession({
		binding: collab,
		key: draft.key,
		epoch: DRAFT_EPOCH,
		loaded: draft.loaded,
		offline: draft.store
			? { stage: 'persist', store: draft.store, persist: 'unsynced' }
			: { stage: 'off' },
		onError,
		stopSync: () => {},
		now: () => clock(),
	});

	const synced = session.serverEpoch(DRAFT_EPOCH).then((verdict) => {
		if (verdict.kind !== 'same') {
			return () => {};
		}

		// A reload reads this time as `baseAt`, but the session doesn't expose it.
		const markSynced = () => {
			const syncedAt = Date.now();

			clock = () => syncedAt;

			try {
				verdict.markSynced();
				baseAt = syncedAt;
			} finally {
				clock = Date.now;
			}
		};

		if (!draft.hasDraft && !session.hasUnsyncedEdits) {
			markSynced();
		}

		return markSynced;
	});

	return {
		ready: synced.then(() => {}),
		saved: async () => {
			(await synced)();
			await session.flush();
			await deleteBeforeMerge(draft.key).catch(console.error);
		},
		baseAt: () => baseAt,
		flush: () => session.flush(),
		dispose: () => session.dispose(),
	};
}
