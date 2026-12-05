import 'fake-indexeddb/auto';
import { afterEach, expect, test, vi } from 'vitest';
import * as idb from 'lib0/indexeddb';
import { buildEditorFromExtensions, getExtensionDependencyFromEditor } from '@lexical/extension';
import { HeadlessExtension } from '@lexical/headless';
import { createYCollabConfig, YCollabExtension } from '@lexical/y';
import { loadYOffline } from '@lexical/y/offline';
import { $getEditor } from 'lexical';
import { uint8ArrayToBase64 } from 'uint8array-extras';

import { listArticles, resetArticle } from '$lib/utils/indexedDb/article';
import { $write, config, legacyEdit, read } from '$lib/yjs/legacy.fixtures';
import { yCollabInput } from './config';
import { attachDraft, DRAFT_EPOCH, openDrafts, type DraftError } from './drafts';
import { readState, seedState } from './headless';
import { migrateLayout, withCurrentLayoutV2 } from './layout';
import { layoutOf, oldTab, stored, storedJSON } from './layout.fixtures';
import { migrateLegacyDraft } from './legacyDraft';
import { openArticleDoc, type ArticleDoc } from './openArticleDoc';
import {
	convertUpdateFormatV1ToV2,
	convertUpdateFormatV2ToV1,
	encodeYDocToUpdateV2,
} from './utils';

vi.mock('./layout', async (original) => {
	const actual = await original<typeof import('./layout')>();
	return { ...actual, migrateLayout: vi.fn(actual.migrateLayout) };
});
vi.mock('./legacyDraft', async (original) => ({
	...(await original<typeof import('./legacyDraft')>()),
	migrateLegacyDraft: vi.fn(),
}));
vi.mock('./drafts', async (original) => {
	const actual = await original<typeof import('./drafts')>();
	return { ...actual, openDrafts: vi.fn(actual.openDrafts) };
});
vi.mock('@lexical/y/offline', async (original) => {
	const actual = await original<typeof import('@lexical/y/offline')>();
	return { ...actual, loadYOffline: vi.fn(actual.loadYOffline) };
});

const $state = () => $getEditor().getEditorState().toJSON();
const settle = () => new Promise((resolve) => setTimeout(resolve));

const article = seedState(config(), $write('stored'));

let keys = 0;
const newKey = () => `article-${keys++}`;

const store = async () => {
	const opened = await openDrafts();
	if (!opened.ok) {
		throw new Error(opened.error.message);
	}
	return opened.value;
};

const stateOf = (opened: ArticleDoc) => encodeYDocToUpdateV2(opened.doc);

/** Binds an editor to the article, as the edit page does. */
const edit = (opened: ArticleDoc) => {
	const editor = buildEditorFromExtensions(
		HeadlessExtension,
		config(),
		createYCollabConfig(yCollabInput(opened.doc, { synced: true, captureTimeout: null }))
	);
	const { collab } = getExtensionDependencyFromEditor(editor, YCollabExtension).output;
	const errors: DraftError[] = [];
	const draft = attachDraft(opened.draft, collab, (error) => errors.push(error));

	return {
		editor,
		draft,
		errors,
		type: async (text: string) => {
			await draft.ready;
			editor.update($write(text), { discrete: true });
			await settle();
			await draft.flush();
		},
		close: async () => {
			await draft.ready;
			await draft.flush();
			draft.dispose();
			editor.dispose();
			opened.destroy();
			await settle();
		},
	};
};

/** Opens the article, types `text` into it and closes it. */
const typeInto = async (key: string, update: Uint8Array | null, text: string) => {
	const editor = edit(
		await openArticleDoc({ id: key, update: update && uint8ArrayToBase64(update) })
	);
	await editor.type(text);
	await editor.close();
};

/** What the store holds for `key`. */
const storedDraft = async (key: string) => {
	const loaded = await loadYOffline({ store: await store(), key, epoch: DRAFT_EPOCH });
	if (!loaded.ok) {
		throw new Error(loaded.error.message);
	}
	loaded.value.slot?.close();
	return loaded.value;
};

/** A draft of a release before @lexical/y/offline, in a database of its own. */
const saveOldDraft = async (key: string, ...draft: Uint8Array[]) => {
	const db = await idb.openDB(key, (db) =>
		idb.createStores(db, [['updates', { autoIncrement: true }], ['custom']])
	);
	const [updates] = idb.transact(db, ['updates']);
	for (const update of draft) {
		await idb.addAutoKey(updates, convertUpdateFormatV2ToV1(update) as never);
	}
	db.close();
};

const databaseExists = async (name: string) =>
	(await indexedDB.databases()).some((database) => database.name === name);

afterEach(() => {
	vi.restoreAllMocks();
	vi.mocked(migrateLayout).mockClear();
	vi.mocked(migrateLegacyDraft).mockReset();
});

test('edits are stored as a draft, and opening the article again shows them', async () => {
	const key = newKey();

	await typeInto(key, article, 'typed');
	const opened = await openArticleDoc({ id: key, update: uint8ArrayToBase64(article) });

	expect(opened.draft.hasDraft).toBe(true);
	expect(read(stateOf(opened))).toEqual(['stored', 'typed']);
	opened.destroy();
});

test('an article opened without edits leaves no draft', async () => {
	const key = newKey();
	const editor = edit(await openArticleDoc({ id: key, update: uint8ArrayToBase64(article) }));

	await editor.close();

	expect(await storedDraft(key)).toMatchObject({ state: null, hasUnsyncedEdits: false });
});

test("a draft's base is the article as it was when the draft was made", async () => {
	const key = newKey();
	const since = seedState(config(), $write('written by someone else since'));

	await typeInto(key, article, 'typed');
	const opened = await openArticleDoc({
		id: key,
		update: uint8ArrayToBase64(withCurrentLayoutV2(since)),
	});
	const { base } = opened.draft.loaded!;

	expect(read(convertUpdateFormatV1ToV2(base!))).toEqual(['stored']);
	expect(read(stateOf(opened))).toEqual(
		expect.arrayContaining(['stored', 'typed', 'written by someone else since'])
	);
	opened.destroy();
});

test('an edit made before the draft is ready stays in the draft', async () => {
	const key = newKey();
	const editor = edit(await openArticleDoc({ id: key, update: uint8ArrayToBase64(article) }));

	editor.editor.update($write('typed at once'), { discrete: true });
	await editor.close();

	const { state, hasUnsyncedEdits } = await storedDraft(key);

	expect(hasUnsyncedEdits).toBe(true);
	expect(read(convertUpdateFormatV1ToV2(state!))).toEqual(['stored', 'typed at once']);
});

test('saving the article removes the draft, and the next draft is based on what was saved', async () => {
	const key = newKey();
	const editor = edit(await openArticleDoc({ id: key, update: uint8ArrayToBase64(article) }));

	await editor.type('saved');
	await editor.draft.saved();

	expect(await storedDraft(key)).toMatchObject({ state: null, hasUnsyncedEdits: false });

	await editor.type('typed after saving');
	await editor.close();

	const { base, hasUnsyncedEdits } = await storedDraft(key);

	expect(hasUnsyncedEdits).toBe(true);
	expect(read(convertUpdateFormatV1ToV2(base!))).toEqual(['stored', 'saved']);
});

test('a draft of an earlier release is moved into the store, and its database deleted', async () => {
	const key = newKey();
	await saveOldDraft(key, oldTab);

	const opened = await openArticleDoc({
		id: key,
		update: uint8ArrayToBase64(withCurrentLayoutV2(stored)),
	});

	expect(opened.draft.hasDraft).toBe(true);
	expect(read(stateOf(opened))).toEqual(['typed in an old tab', ...read(stored)]);
	expect(await databaseExists(key)).toBe(false);
	expect((await storedDraft(key)).hasUnsyncedEdits).toBe(true);
	opened.destroy();
});

test('a copy an earlier release kept of an article it only opened is deleted, not moved', async () => {
	const key = newKey();
	await saveOldDraft(key, stored);

	const opened = await openArticleDoc({ id: key, update: uint8ArrayToBase64(stored) });

	expect(opened.draft.hasDraft).toBe(false);
	expect(await databaseExists(key)).toBe(false);
	expect((await storedDraft(key)).state).toBeNull();
	opened.destroy();
});

test('a Yjs 13 draft of an earlier release is migrated by the server and moved', async () => {
	const key = newKey();
	await saveOldDraft(key, legacyEdit($write('typed in the Yjs 13 editor')));
	vi.mocked(migrateLegacyDraft).mockResolvedValue(
		seedState(config(), $write('typed in the Yjs 13 editor'))
	);

	const opened = await openArticleDoc({ id: key, update: null });

	expect(opened.legacyDraftFailed).toBe(false);
	expect(read(stateOf(opened))).toEqual(['typed in the Yjs 13 editor']);
	expect(await databaseExists(key)).toBe(false);
	opened.destroy();
});

test('a Yjs 13 draft that fails to migrate is kept where it is', async () => {
	const key = newKey();
	vi.spyOn(console, 'error').mockImplementation(() => {});
	await saveOldDraft(key, legacyEdit($write('typed in the Yjs 13 editor')));
	vi.mocked(migrateLegacyDraft).mockRejectedValue(new Error('503'));

	const opened = await openArticleDoc({ id: key, update: uint8ArrayToBase64(article) });

	expect(opened.legacyDraftFailed).toBe(true);
	expect(read(stateOf(opened))).toEqual(['stored']);
	expect(await databaseExists(key)).toBe(true);
	opened.destroy();
});

test('a draft of a new article on an older layout is migrated, and the draft keeps the migration', async () => {
	const key = newKey();
	await saveOldDraft(key, stored);

	const opened = await openArticleDoc({ id: key, update: null });

	expect(layoutOf(stateOf(opened))).toBeNull();
	expect(readState(config(), stateOf(opened), $state)).toEqual(storedJSON);

	await edit(opened).close();

	expect(layoutOf(convertUpdateFormatV1ToV2((await storedDraft(key)).state!))).toBeNull();

	vi.mocked(migrateLayout).mockClear();
	(await openArticleDoc({ id: key, update: null })).destroy();

	expect(migrateLayout).toHaveReturnedWith(null);
});

test('a server copy on an older layout is migrated when it is opened', async () => {
	const opened = await openArticleDoc({ id: newKey(), update: uint8ArrayToBase64(stored) });

	expect(layoutOf(stateOf(opened))).toBeNull();
	expect(readState(config(), stateOf(opened), $state)).toEqual(storedJSON);
	opened.destroy();
});

test('an article that fails to migrate opens as it is, read only', async () => {
	const error = vi.spyOn(console, 'error').mockImplementation(() => {});
	vi.mocked(migrateLayout).mockImplementationOnce(() => {
		throw new Error('post-condition');
	});

	const opened = await openArticleDoc({ id: newKey(), update: uint8ArrayToBase64(stored) });

	expect(error).toHaveBeenCalledWith(new Error('post-condition'));
	expect(layoutOf(stateOf(opened))).toBe(3);
	opened.destroy();
});

test('a draft that cannot be fully read shows what can be, and is not written to', async () => {
	const key = newKey();
	const readable = seedState(config(), $write('readable part'));
	vi.mocked(loadYOffline).mockResolvedValueOnce({
		ok: false,
		error: {
			code: 'corrupt',
			where: 'slot',
			epoch: DRAFT_EPOCH,
			message: 'corrupt',
			salvage: {
				state: convertUpdateFormatV2ToV1(readable),
				readableRows: 1,
				unreadableRows: 1,
			},
		},
	});

	const opened = await openArticleDoc({ id: key, update: null });

	expect(opened.draftError).toMatchObject({ code: 'corrupt' });
	expect(read(stateOf(opened))).toEqual(['readable part']);

	const editor = edit(opened);
	await editor.type('typed');
	await editor.close();

	expect((await storedDraft(key)).state).toBeNull();
});

test('without a store, the article opens and nothing is stored', async () => {
	const key = newKey();
	vi.mocked(openDrafts).mockResolvedValueOnce({
		ok: false,
		error: { code: 'unavailable', message: 'unavailable' },
	});

	const opened = await openArticleDoc({ id: key, update: uint8ArrayToBase64(article) });

	expect(opened.draftError).toMatchObject({ code: 'unavailable' });
	expect(read(stateOf(opened))).toEqual(['stored']);

	const editor = edit(opened);
	await editor.type('typed');
	await editor.close();

	expect((await storedDraft(key)).state).toBeNull();
});

test('the drafts listed are the stored ones and those of earlier releases, and a reset removes both', async () => {
	const key = newKey();
	const old = newKey();

	await typeInto(key, article, 'typed');
	await saveOldDraft(old, oldTab);

	const names = (await listArticles()).map(({ name }) => name);

	expect(names).toEqual(expect.arrayContaining([key, old]));
	expect(names).not.toContain('drafts');

	await resetArticle(key);
	await resetArticle(old);

	const after = (await listArticles()).map(({ name }) => name);

	expect(after).not.toContain(key);
	expect(after).not.toContain(old);
});
