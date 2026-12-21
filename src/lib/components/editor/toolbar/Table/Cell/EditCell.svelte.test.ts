import { afterEach, expect, test } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { $getRoot as getRoot } from 'lexical';
import { buildEditorFromExtensions, type LexicalEditorWithDispose } from '@lexical/extension';
import {
	$createTableNodeWithDimensions as createTableNodeWithDimensions,
	type TableCellNode,
	type TableNode,
	type TableRowNode,
} from '@lexical/table';

import { articleExtension } from '../../../config/article';
import { ATableExtension } from '../../../plugins/Overrides/Table/ATableExtension';
import EditCell from './EditCell.svelte';

const cleanups: (() => void)[] = [];

afterEach(() => {
	cleanups.splice(0).forEach((cleanup) => cleanup());
	document.body.replaceChildren();
});

const setup = (colWidths?: number[]) => {
	const editor: LexicalEditorWithDispose = buildEditorFromExtensions(
		articleExtension(null, true, null),
		ATableExtension
	);
	const root = document.createElement('div');
	document.body.append(root);
	editor.setRootElement(root);

	editor.update(
		() => {
			const table = createTableNodeWithDimensions(1, 2, false);
			table.setColWidths(colWidths);
			getRoot().append(table);
		},
		{ discrete: true }
	);

	const [selectedTable, selectedNode] = editor.read(() => {
		const table = getRoot().getFirstChild() as TableNode;
		return [table, (table.getFirstChild() as TableRowNode).getFirstChild() as TableCellNode];
	});

	const component = mount(EditCell, {
		target: document.body,
		props: { selectedTable, selectedNode },
		context: new Map([['editor', editor]]),
	});
	flushSync();
	cleanups.push(() => {
		unmount(component);
		editor.dispose();
	});

	const input = document.querySelector('input') as HTMLInputElement;

	return {
		cols: () => [...root.querySelectorAll('col')].map((col) => col.style.width),
		minWidth: () => root.querySelector('table')!.style.minWidth,
		widths: () => editor.read(() => (getRoot().getFirstChild() as TableNode).getColWidths()),
		type: (value: string) => {
			input.value = value;
			input.dispatchEvent(new Event('input', { bubbles: true }));
			input.dispatchEvent(new Event('change', { bubbles: true }));
			flushSync();
			editor.update(() => {}, { discrete: true });
		},
	};
};

test('existing widths are rem when the table is first rendered', () => {
	expect(setup([41, 50]).cols()).toEqual(['2.5625rem', '3.125rem']);
});

test('setting a width stores a px number and renders rem', () => {
	const { cols, minWidth, type, widths } = setup();

	type('240');

	expect(widths()).toEqual([240, undefined]);
	expect(cols()).toEqual(['15rem', '']);
	expect(minWidth()).toBe('15rem');
});

test('clearing the width makes the column auto again', () => {
	const { cols, type, widths } = setup([240, 100]);

	type('');

	expect(widths()).toEqual([undefined, 100]);
	expect(cols()).toEqual(['', '6.25rem']);
});

test('a width over the limit is stored as the limit', () => {
	const { type, widths } = setup();

	type('99999');

	expect(widths()).toEqual([5000, undefined]);
});
