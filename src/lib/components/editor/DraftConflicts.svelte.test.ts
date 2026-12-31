import { afterEach, expect, test, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import {
	$createParagraphNode as createParagraphNode,
	$createTextNode as createTextNode,
	$getRoot as getRoot,
	type ElementNode,
	type TextNode,
} from 'lexical';
import {
	$getBlockId as getBlockId,
	buildEditorFromExtensions,
	type LexicalEditorWithDispose,
} from '@lexical/extension';

import { articleExtension } from './config/article';
import DraftConflicts from './DraftConflicts.svelte';
import type { Conflicts, SerializedNode } from '#lib/y/conflicts.js';

let component: ReturnType<typeof mount> | undefined;
const editors: LexicalEditorWithDispose[] = [];

afterEach(() => {
	if (component) {
		unmount(component);
		component = undefined;
	}
	editors.splice(0).forEach((editor) => editor.dispose());
	document.body.replaceChildren();
	localStorage.clear();
});

const paragraph = (id: string, text: string) =>
	({
		type: 'paragraph',
		version: 1,
		format: '',
		indent: 0,
		direction: null,
		textFormat: 0,
		textStyle: '',
		$: { blockId: id },
		children: [{ type: 'text', version: 1, text, format: 0, detail: 0, mode: 'normal', style: '' }],
	}) as unknown as SerializedNode;

/** An editor showing `texts`, merged from a draft and what others saved. */
const setup = (...texts: string[]) => {
	const editor = buildEditorFromExtensions(articleExtension(null, true, null));
	editors.push(editor);
	const root = document.createElement('div');
	root.contentEditable = 'true';
	document.body.append(root);
	editor.setRootElement(root);
	editor.update(
		() => {
			getRoot()
				.clear()
				.append(...texts.map((text) => createParagraphNode().append(createTextNode(text))));
		},
		{ discrete: true }
	);
	const ids = editor.read(() =>
		getRoot()
			.getChildren()
			.map((node) => getBlockId(node)!)
	);

	return { editor, root, ids };
};

const show = (editor: LexicalEditorWithDispose, conflicts: Conflicts, isBehind = false) => {
	const target = document.createElement('div');
	document.body.prepend(target);
	component = mount(DraftConflicts, { target, props: { editor, conflicts, isBehind } });
	flushSync();
	return target;
};

const texts = (editor: LexicalEditorWithDispose) =>
	editor.read(() =>
		getRoot()
			.getChildren()
			.map((node) => node.getTextContent())
	);

const card = (target: HTMLElement, version: string) =>
	target.querySelector<HTMLElement>(`[data-version="${version}"]`)!;

const createConflicts = (ids: string[]): Conflicts => ({
	key: 'article',
	baseAt: 1,
	blocks: [
		{
			id: ids[0],
			base: paragraph(ids[0], 'after two hours'),
			yours: paragraph(ids[0], 'after three hours'),
			theirs: paragraph(ids[0], 'after four hours'),
		},
	],
	yoursOrder: ids,
	theirsOrder: ids,
});

test('each version of a conflicting block is shown marked against the block before the draft', async () => {
	const { editor, ids } = setup('after fourthree hours', 'untouched');
	const target = show(editor, createConflicts(ids));

	await vi.waitFor(() =>
		expect(card(target, 'merged').querySelector('[data-diff]')).not.toBeNull()
	);

	const marks = (version: string) =>
		[...card(target, version).querySelectorAll<HTMLElement>('[data-diff]')].map((element) => [
			element.dataset.diff,
			element.textContent,
		]);

	// The same word diff as comparing two versions of an article in its history.
	expect(marks('yours')).toEqual([
		['change', 'after twohree hours'],
		['delete', 'wo'],
		['insert', 'hree'],
	]);
	expect(marks('theirs')).toEqual([
		['change', 'after twofour hours'],
		['delete', 'two'],
		['insert', 'four'],
	]);
	expect(marks('merged')).toEqual([
		['change', 'after twofourthree hours'],
		['delete', 'two'],
		['insert', 'fourthree'],
	]);
	expect(target.textContent).toContain('Legend:');
});

test('the conflicting block is marked as modified in the editor until a version is picked', async () => {
	const { editor, root, ids } = setup('after fourthree hours', 'untouched');
	const target = show(editor, createConflicts(ids));
	const block = () => root.children[0] as HTMLElement;

	expect(block().style.outline).toContain('dotted');
	expect(root.children[1].getAttribute('style') ?? '').not.toContain('outline');

	card(target, 'yours').querySelector('button')!.click();
	flushSync();

	expect(block().style.outline).toBe('');
});

test('picking a version puts it in the editor, and the notice goes once nothing is left', () => {
	const { editor, ids } = setup('after fourthree hours', 'untouched');
	const target = show(editor, createConflicts(ids));

	card(target, 'theirs').querySelector('button')!.click();
	flushSync();

	expect(texts(editor)).toEqual(['after four hours', 'untouched']);
	expect(target.querySelector('section')).toBeNull();
	expect(JSON.parse(localStorage.getItem('draftConflicts:article')!)).toEqual({
		baseAt: 1,
		blocks: { [`${ids[0]}@0-1`]: expect.any(String) },
	});
});

test('keeping the merged block leaves the editor as it is', () => {
	const { editor, ids } = setup('after fourthree hours', 'untouched');
	const target = show(editor, createConflicts(ids));

	card(target, 'merged').querySelector('button')!.click();
	flushSync();

	expect(texts(editor)).toEqual(['after fourthree hours', 'untouched']);
	expect(target.querySelector('section')).toBeNull();
});

test('the merged version follows edits in the editor', async () => {
	const { editor, ids } = setup('after fourthree hours', 'untouched');
	const target = show(editor, createConflicts(ids));
	await vi.waitFor(() => expect(card(target, 'merged').textContent).toContain('fourthree'));

	editor.update(
		() => {
			((getRoot().getFirstChild() as ElementNode).getFirstChild() as TextNode).setTextContent(
				'after four hours'
			);
		},
		{ discrete: true }
	);

	await vi.waitFor(() => expect(card(target, 'merged').textContent).not.toContain('fourthree'), {
		timeout: 2000,
	});
	expect(card(target, 'merged').textContent).toContain('four');
});

const twoSentences = (ids: string[]): Conflicts => ({
	key: 'article',
	baseAt: 1,
	blocks: [
		{
			id: ids[0],
			base: paragraph(ids[0], 'One two. Untouched. Three four.'),
			yours: paragraph(ids[0], 'One mine. Untouched. Three mine.'),
			theirs: paragraph(ids[0], 'One theirs. Untouched. Three theirs.'),
		},
	],
	yoursOrder: ids,
	theirsOrder: ids,
});

test('each sentence both sides changed is a choice of its own', async () => {
	const { editor, ids } = setup('One theirsmine. Untouched. Three theirsmine.');
	const target = show(editor, twoSentences(ids));
	const rows = () => [...target.querySelectorAll<HTMLElement>('[data-row]')];

	expect(rows()).toHaveLength(2);
	await vi.waitFor(() => expect(rows()[1].textContent).toContain('Three'));
	expect(rows()[0].textContent).not.toContain('Three');
	expect(rows()[0].textContent).not.toContain('Untouched');

	rows()[0].querySelector<HTMLElement>('[data-version="yours"] button')!.click();
	flushSync();
	expect(texts(editor)[0]).toBe('One mine. Untouched. Three theirsmine.');
	expect(rows()).toHaveLength(1);

	rows()[0].querySelector<HTMLElement>('[data-version="theirs"] button')!.click();
	flushSync();
	expect(texts(editor)[0]).toBe('One mine. Untouched. Three theirs.');
	expect(target.querySelector('section')).toBeNull();
});

test('conflicts found on submit say why it was not submitted, and are scrolled to', () => {
	const { editor, ids } = setup('after fourthree hours', 'untouched');
	const scrollIntoView = vi.fn();
	Element.prototype.scrollIntoView = scrollIntoView;

	expect(show(editor, createConflicts(ids)).querySelector('[role="alert"]')).toBeNull();
	unmount(component!);
	component = undefined;
	expect(
		show(editor, createConflicts(ids), true).querySelector('[role="alert"]')?.textContent
	).toMatch(/wasn't submitted/);
	expect(scrollIntoView).toHaveBeenCalledTimes(1);
});
