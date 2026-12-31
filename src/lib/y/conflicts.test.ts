import 'fake-indexeddb/auto';
import { afterEach, expect, test, vi } from 'vitest';
import { buildEditorFromExtensions, getExtensionDependencyFromEditor } from '@lexical/extension';
import { HeadlessExtension } from '@lexical/headless';
import { createYCollabConfig, YCollabExtension } from '@lexical/y';
import { readYState } from '@lexical/y/headless';
import { $getRoot, type ElementNode, type TextNode } from 'lexical';
import { uint8ArrayToBase64 } from 'uint8array-extras';

import { resetArticle } from '#lib/utils/indexedDb/article.js';
import { $paragraph, config, edited } from '#lib/yjs/legacy.fixtures.ts';
import { yCollabInput } from './config';
import {
	$readBlock,
	$useChunk,
	$useVersion,
	getOpenParts,
	resolveConflict,
	type Conflicts,
	type SerializedNode,
} from './conflicts';
import { readBeforeMerge } from './beforeMerge';
import { attachDraft } from './drafts';
import { seedState } from './headless';
import { openArticleDoc } from './openArticleDoc';

vi.mock('@lexical/y/headless', async (original) => {
	const actual = await original<typeof import('@lexical/y/headless')>();
	return { ...actual, readYState: vi.fn(actual.readYState) };
});

const settle = () => new Promise((resolve) => setTimeout(resolve));

const $setText = (index: number, text: string) =>
	(($getRoot().getChildAtIndex(index) as ElementNode).getFirstChild() as TextNode).setTextContent(
		text
	);

const $remove = (index: number) => $getRoot().getChildAtIndex(index)!.remove();

const getText = (node: SerializedNode | null) =>
	node && (node.children ?? []).map((child) => (child as { text?: string }).text).join('');

const base = seedState(config(), () => {
	$getRoot().append(
		$paragraph('after two hours'),
		$paragraph('codec moved quickly'),
		$paragraph('untouched')
	);
});

let keys = 0;
const newKey = () => `conflicts-${keys++}`;

/** Opens the article with an editor bound to it, as the edit page does. */
const open = async (key: string, update: Uint8Array) => {
	const opened = await openArticleDoc({ id: key, update: uint8ArrayToBase64(update) });
	const editor = buildEditorFromExtensions(
		HeadlessExtension,
		config(),
		createYCollabConfig(yCollabInput(opened.doc, { synced: true, captureTimeout: null }))
	);
	const { collab } = getExtensionDependencyFromEditor(editor, YCollabExtension).output;
	const draft = attachDraft(opened.draft, collab, () => {});
	await draft.ready;

	return {
		editor,
		readConflicts: () => opened.readConflicts(editor),
		blocks: () =>
			editor.read(() =>
				$getRoot()
					.getChildren()
					.map((node) => node.getTextContent())
			),
		saved: () => draft.saved(),
		mergeNewerSave: (update: Uint8Array) =>
			opened.mergeNewerSave(editor, uint8ArrayToBase64(update), draft.baseAt()),
		update: async ($edit: () => void) => {
			editor.update($edit, { discrete: true });
			await settle();
			await draft.flush();
		},
		close: async () => {
			await draft.flush();
			draft.dispose();
			editor.dispose();
			opened.destroy();
			await settle();
		},
	};
};

/** A draft of `base` with `$edit` made in it. */
const createDraft = async ($edit: () => void, from = base) => {
	const key = newKey();
	const article = await open(key, from);
	await article.update($edit);
	await article.close();
	return key;
};

/** The draft opened again after others saved `$theirs`. */
const reopen = async (key: string, $theirs: () => void, from = base) => {
	const server = await edited(from, $theirs);
	const article = await open(key, server);
	return { article, conflicts: article.readConflicts(), server };
};

const summary = (conflicts: Conflicts | null) =>
	conflicts?.blocks.map(({ base, yours, theirs }) => [
		getText(base),
		getText(yours),
		getText(theirs),
	]);

afterEach(() => {
	localStorage.clear();
	vi.mocked(readYState).mockClear();
});

test('a block the draft and others both changed is a conflict, with each version', async () => {
	const key = await createDraft(() => $setText(0, 'after three hours'));
	const { article, conflicts } = await reopen(key, () => $setText(0, 'after four hours'));

	expect(summary(conflicts)).toEqual([
		['after two hours', 'after three hours', 'after four hours'],
	]);
	expect(article.blocks()[0]).not.toMatch(/^after (three|four) hours$/);
	await article.close();
});

test('blocks only others changed, or only the draft, are no conflict', async () => {
	const key = await createDraft(() => $setText(0, 'after three hours'));
	const { article, conflicts } = await reopen(key, () => $setText(2, 'touched'));

	expect(conflicts).toBeNull();
	expect(article.blocks()).toEqual(['after three hours', 'codec moved quickly', 'touched']);
	await article.close();
});

test('the same change made in the draft and by others is a conflict, as the merge makes it twice', async () => {
	const key = await createDraft(() => $setText(0, 'after three hours'));
	const { article, conflicts } = await reopen(key, () => $setText(0, 'after three hours'));

	expect(article.blocks()[0]).toBe('after threethree hours');
	expect(summary(conflicts)).toEqual([
		['after two hours', 'after three hours', 'after three hours'],
	]);
	await article.close();
});

test('blocks the draft and others deleted are no conflict', async () => {
	const key = await createDraft(() => $remove(1));
	const { article, conflicts } = await reopen(key, () => $remove(1));

	expect(conflicts).toBeNull();
	expect(article.blocks()).toEqual(['after two hours', 'untouched']);
	await article.close();
});

test('nothing is compared when nobody saved since the draft began', async () => {
	const key = await createDraft(() => $setText(0, 'after three hours'));
	const article = await open(key, base);
	vi.mocked(readYState).mockClear();

	expect(article.readConflicts()).toBeNull();
	expect(readYState).not.toHaveBeenCalled();
	await article.close();
});

test('nothing is compared without a draft', async () => {
	const article = await open(newKey(), await edited(base, () => $setText(0, 'after four hours')));
	vi.mocked(readYState).mockClear();

	expect(article.readConflicts()).toBeNull();
	expect(readYState).not.toHaveBeenCalled();
	await article.close();
});

test('a block the draft deleted and others changed is a conflict, and so is the block their text ends up in', async () => {
	const key = await createDraft(() => $remove(1));
	const { article, conflicts } = await reopen(key, () => $setText(1, 'codec ended early'));

	expect(article.blocks()).toEqual(['after two hours', 'ended earlyuntouched']);
	expect(summary(conflicts)).toEqual([
		['untouched', 'untouched', 'untouched'],
		['codec moved quickly', null, 'codec ended early'],
	]);
	await article.close();
});

test('a block others deleted and the draft changed is a conflict, and so is the block its text ends up in', async () => {
	const key = await createDraft(() => $setText(1, 'codec moved slowly'));
	const { article, conflicts } = await reopen(key, () => $remove(1));

	expect(summary(conflicts)).toEqual([
		['untouched', 'untouched', 'untouched'],
		['codec moved quickly', 'codec moved slowly', null],
	]);
	await article.close();
});

test('a resolved conflict is not shown again, until others change the block again', async () => {
	const key = await createDraft(() => $setText(0, 'after three hours'));
	const first = await reopen(key, () => $setText(0, 'after four hours'));
	resolveConflict(first.conflicts!, first.conflicts!.blocks[0]);
	await first.article.close();

	const again = await open(key, first.server);
	expect(again.readConflicts()).toBeNull();
	await again.close();

	const changedAgain = await open(
		key,
		await edited(first.server, () => $setText(0, 'after five hours'))
	);
	expect(getText(changedAgain.readConflicts()!.blocks[0].theirs)).toBe('after five hours');
	await changedAgain.close();
});

test('a conflict resolved for an earlier draft is shown for a new one', async () => {
	const key = await createDraft(() => $setText(0, 'after three hours'));
	const { article, conflicts, server } = await reopen(key, () => $setText(0, 'after four hours'));
	resolveConflict({ ...conflicts!, baseAt: 1 }, conflicts!.blocks[0]);
	await article.close();

	const again = await open(key, server);
	expect(again.readConflicts()).not.toBeNull();
	await again.close();
});

test('using either version replaces the merged block, and keeps its id', async () => {
	const key = await createDraft(() => $setText(0, 'after three hours'));
	const { article, conflicts } = await reopen(key, () => $setText(0, 'after four hours'));
	const [conflict] = conflicts!.blocks;

	await article.update(() => $useVersion(conflicts!, conflict, 'yours'));
	expect(article.blocks()[0]).toBe('after three hours');

	await article.update(() => $useVersion(conflicts!, conflict, 'theirs'));
	expect(article.blocks()[0]).toBe('after four hours');
	expect(article.editor.read(() => getText($readBlock(conflict.id)))).toBe('after four hours');
	await article.close();
});

test('using their version of a block the draft deleted puts it back where they have it', async () => {
	const key = await createDraft(() => $remove(1));
	const { article, conflicts } = await reopen(key, () => $setText(1, 'codec ended early'));
	const [stray, deleted] = conflicts!.blocks;

	expect(article.editor.read(() => $readBlock(deleted.id))).toBeNull();
	await article.update(() => $useVersion(conflicts!, deleted, 'theirs'));
	await article.update(() => $useVersion(conflicts!, stray, 'theirs'));

	expect(article.blocks()).toEqual(['after two hours', 'codec ended early', 'untouched']);
	await article.close();
});

test('using the version of whoever deleted the block deletes it', async () => {
	const key = await createDraft(() => $setText(1, 'codec moved slowly'));
	const { article, conflicts } = await reopen(key, () => $remove(1));
	const [stray, changed] = conflicts!.blocks;

	await article.update(() => $useVersion(conflicts!, changed, 'theirs'));
	await article.update(() => $useVersion(conflicts!, stray, 'yours'));

	expect(article.blocks()).toEqual(['after two hours', 'untouched']);
	await article.close();
});

test('each later visit shows the draft as it was before the merge, as the merged draft is stored', async () => {
	const key = await createDraft(() => $setText(1, 'codec moved slowly'));
	const first = await reopen(key, () => $remove(1));
	await first.article.close();

	const again = await open(key, first.server);

	expect(summary(again.readConflicts())).toEqual([
		['untouched', 'untouched', 'untouched'],
		['codec moved quickly', 'codec moved slowly', null],
	]);
	await again.close();
});

test('a save after an earlier merge is compared with that merge', async () => {
	const key = await createDraft(() => $setText(0, 'after three hours'));
	const first = await reopen(key, () => $setText(0, 'after four hours'));
	await first.article.close();

	const again = await open(key, await edited(first.server, () => $setText(0, 'after five hours')));
	const [conflict] = again.readConflicts()!.blocks;

	expect(getText(conflict.base)).toBe('after four hours');
	// Yjs orders the two inserts by the random ids of their clients.
	expect(getText(conflict.yours)).toMatch(/^after (fourthree|threefour) hours$/);
	expect(getText(conflict.theirs)).toBe('after five hours');
	await again.close();
});

test('saving the article lets go of the draft as it was before the merge', async () => {
	const key = await createDraft(() => $setText(0, 'after three hours'));
	const { article } = await reopen(key, () => $setText(0, 'after four hours'));
	expect(await readBeforeMerge(key)).not.toBeNull();

	await article.saved();

	expect(await readBeforeMerge(key)).toBeNull();
	await article.close();
});

test('resetting the draft lets go of it as it was before the merge', async () => {
	const key = await createDraft(() => $setText(0, 'after three hours'));
	const { article } = await reopen(key, () => $setText(0, 'after four hours'));
	await article.close();

	await resetArticle(key);

	expect(await readBeforeMerge(key)).toBeNull();
});

const sentences = seedState(config(), () => {
	$getRoot().append($paragraph('One two. Untouched. Three four.'), $paragraph('untouched'));
});

test('sentences of one paragraph changed on different sides are no conflict', async () => {
	const key = await createDraft(() => $setText(0, 'One mine. Untouched. Three four.'), sentences);
	const { article, conflicts } = await reopen(
		key,
		() => $setText(0, 'One two. Untouched. Three theirs.'),
		sentences
	);

	expect(conflicts).toBeNull();
	expect(article.blocks()[0]).toBe('One mine. Untouched. Three theirs.');
	await article.close();
});

test('each sentence both sides changed is chosen on its own', async () => {
	const key = await createDraft(() => $setText(0, 'One mine. Untouched. Three mine.'), sentences);
	const { article, conflicts } = await reopen(
		key,
		() => $setText(0, 'One theirs. Untouched. Three theirs.'),
		sentences
	);
	const [conflict] = conflicts!.blocks;
	const chunks = () =>
		getOpenParts(
			{},
			conflict,
			article.editor.read(() => $readBlock(conflict.id))
		).map((chunk) => chunk!.key);
	const [first, second] = chunks();

	await article.update(() => $useChunk(conflict, first, 'yours'));
	await article.update(() => $useChunk(conflict, second, 'theirs'));

	expect(article.blocks()[0]).toBe('One mine. Untouched. Three theirs.');
	await article.close();
});

test('a tab behind a save merges it and finds the blocks both changed', async () => {
	const article = await open(newKey(), base);
	await article.update(() => $setText(0, 'after three hours'));

	const merged = await article.mergeNewerSave(
		await edited(base, () => $setText(0, 'after four hours'))
	);

	expect(summary(merged!.conflicts)).toEqual([
		['after two hours', 'after three hours', 'after four hours'],
	]);
	expect(article.blocks()[0]).not.toMatch(/^after (three|four) hours$/);
	await article.close();
});

test('a tab behind a save of other blocks merges it with no conflict', async () => {
	const article = await open(newKey(), base);
	await article.update(() => $setText(0, 'after three hours'));

	const merged = await article.mergeNewerSave(await edited(base, () => $setText(2, 'touched')));

	expect(merged).toEqual({ conflicts: null });
	expect(article.blocks()).toEqual(['after three hours', 'codec moved quickly', 'touched']);
	await article.close();
});

test('what a tab merged shows the same conflicts after a reload', async () => {
	const key = newKey();
	const article = await open(key, base);
	await article.update(() => $setText(0, 'after three hours'));
	const server = await edited(base, () => $setText(0, 'after four hours'));
	const merged = await article.mergeNewerSave(server);
	await article.close();

	const reloaded = await open(key, server);

	expect(summary(reloaded.readConflicts())).toEqual(summary(merged!.conflicts));
	await reloaded.close();
});

test('what a tab opened on a draft merged shows the same conflicts after a reload', async () => {
	const key = await createDraft(() => $setText(0, 'after three hours'));
	const article = await open(key, base);
	await article.update(() => $setText(1, 'codec moved slowly'));
	const server = await edited(base, () => $setText(0, 'after four hours'));
	const merged = await article.mergeNewerSave(server);
	await article.close();

	const reloaded = await open(key, server);

	expect(summary(merged!.conflicts)).toEqual([
		['after two hours', 'after three hours', 'after four hours'],
	]);
	expect(summary(reloaded.readConflicts())).toEqual(summary(merged!.conflicts));
	await reloaded.close();
});

test('a version is used while the caret is in the block it replaces', async () => {
	const key = await createDraft(() => $setText(0, 'One mine. Untouched. Three mine.'), sentences);
	const { article, conflicts } = await reopen(
		key,
		() => $setText(0, 'One theirs. Untouched. Three theirs.'),
		sentences
	);
	const [conflict] = conflicts!.blocks;
	const [first] = getOpenParts(
		{},
		conflict,
		article.editor.read(() => $readBlock(conflict.id))
	).map((chunk) => chunk!.key);
	const caret = () =>
		article.update(() => ($getRoot().getFirstChildOrThrow() as ElementNode).selectEnd());

	await caret();
	await article.update(() => $useChunk(conflict, first, 'yours'));
	expect(article.blocks()[0]).toMatch(/^One mine\. /);

	await caret();
	await article.update(() => $useVersion(conflicts!, conflict, 'theirs'));
	expect(article.blocks()[0]).toBe('One theirs. Untouched. Three theirs.');
	await article.close();
});
