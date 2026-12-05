import 'fake-indexeddb/auto';
import { afterEach, expect, test, vi } from 'vitest';
import * as idb from 'lib0/indexeddb';
import { $getEditor } from 'lexical';
import { uint8ArrayToBase64 } from 'uint8array-extras';

import { readState } from './headless';
import { migrateLayout, withCurrentLayoutV2 } from './layout';
import { layoutOf, oldTab, stored, storedJSON } from './layout.fixtures';
import { openArticleDoc } from './openArticleDoc';
import {
	convertUpdateFormatV1ToV2,
	convertUpdateFormatV2ToV1,
	encodeYDocToUpdateV2,
} from './utils';
import { config, read } from '$lib/yjs/legacy.fixtures';

vi.mock('./layout', async (original) => {
	const actual = await original<typeof import('./layout')>();
	return { ...actual, migrateLayout: vi.fn(actual.migrateLayout) };
});

const $state = () => $getEditor().getEditorState().toJSON();

let ids = 0;

/** @param draft V2 updates, stored as V1 like the editor does. */
const saveDraft = async (...draft: Uint8Array[]) => {
	const id = `draft-${ids++}`;
	const db = await idb.openDB(id, (db) =>
		idb.createStores(db, [['updates', { autoIncrement: true }], ['custom']])
	);
	const [updates] = idb.transact(db, ['updates']);

	for (const update of draft) {
		await idb.addAutoKey(updates, convertUpdateFormatV2ToV1(update) as never);
	}

	db.close();

	return id;
};

const savedDraft = async (id: string) => {
	const db = await idb.openDB(id, () => {});
	const [updates] = idb.transact(db, ['updates'], 'readonly');
	const draft = (await idb.getAll(updates)) as Uint8Array[];

	db.close();

	return draft.map((update) => convertUpdateFormatV1ToV2(update));
};

const open = async (options: Parameters<typeof openArticleDoc>[0]) => {
	const article = await openArticleDoc(options);
	const state = encodeYDocToUpdateV2(article.doc);

	await article.destroy();

	return state;
};

afterEach(() => {
	vi.restoreAllMocks();
});

test('a draft of a new article on an older layout is migrated, and the draft keeps the migration', async () => {
	const id = await saveDraft(stored);

	const state = await open({ id, update: null });

	expect(layoutOf(state)).toBeNull();
	expect(readState(config(), state, $state)).toEqual(storedJSON);
	expect(layoutOf(...(await savedDraft(id)))).toBeNull();

	vi.mocked(migrateLayout).mockClear();
	await open({ id, update: null });

	expect(migrateLayout).toHaveReturnedWith(null);
});

test('a draft on an older layout keeps its edits on a migrated server copy', async () => {
	const id = await saveDraft(oldTab);
	const update = uint8ArrayToBase64(withCurrentLayoutV2(stored));

	const state = await open({ id, update });

	expect(migrateLayout).toHaveReturnedWith(null);
	expect(layoutOf(state)).toBeNull();
	expect(read(state)).toEqual(['typed in an old tab', ...read(stored)]);
});

test('a server copy on an older layout is migrated when it is opened', async () => {
	const id = await saveDraft();

	const state = await open({ id, update: uint8ArrayToBase64(stored) });

	expect(layoutOf(state)).toBeNull();
	expect(readState(config(), state, $state)).toEqual(storedJSON);
});

test('an article that fails to migrate opens as it is, read only', async () => {
	const error = vi.spyOn(console, 'error').mockImplementation(() => {});
	vi.mocked(migrateLayout).mockImplementationOnce(() => {
		throw new Error('post-condition');
	});
	const id = await saveDraft(oldTab);

	const state = await open({ id, update: null });

	expect(error).toHaveBeenCalledWith(new Error('post-condition'));
	expect(layoutOf(state)).toBe(3);
	expect(read(state)).toEqual(['typed in an old tab', ...read(stored)]);
});
