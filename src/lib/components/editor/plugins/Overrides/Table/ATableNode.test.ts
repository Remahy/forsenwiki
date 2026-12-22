import { expect, test } from 'vitest';
import { $getRoot } from 'lexical';
import { buildEditorFromExtensions } from '@lexical/extension';
import { $generateNodesFromDOM } from '@lexical/html';
import { $createTableNodeWithDimensions, $isTableNode, type TableNode } from '@lexical/table';

import { articleExtension } from '../../../config/article';
import { $createFloatBlockNode, type FloatBlockNode } from '$lib/lexical/custom';

test('a table gains and loses its scroll wrapper when its block starts or stops floating', () => {
	const editor = buildEditorFromExtensions(articleExtension(null, true, null));
	const root = document.createElement('div');
	editor.setRootElement(root);

	let float: FloatBlockNode;
	editor.update(
		() => {
			const table = $createTableNodeWithDimensions(1, 2, false);
			table.setColWidths([200, 300]);
			float = $createFloatBlockNode({ float: 'none', width: 400 }).append(table);
			$getRoot().append(float);
		},
		{ discrete: true }
	);

	const table = () => root.querySelector('table')!;
	const colMinWidths = () => [...root.querySelectorAll('col')].map((col) => col.style.minWidth);

	expect(table().closest('.overflow-x-auto')).not.toBeNull();
	expect(table().style.minWidth).toBe('31.25rem');
	expect(colMinWidths()).toEqual(['12.5rem', '18.75rem']);

	editor.update(() => float.setFloat('right'), { discrete: true });

	expect(table().closest('.overflow-x-auto')).toBeNull();
	expect(table().style.minWidth).toBe('');
	expect(colMinWidths()).toEqual(['', '']);

	editor.update(() => float.setFloat('clear'), { discrete: true });

	expect(table().closest('.overflow-x-auto')).not.toBeNull();

	editor.dispose();
});

const importColWidths = (html: string) => {
	const editor = buildEditorFromExtensions(articleExtension(null, true, null));
	let widths;

	editor.update(
		() => {
			const dom = new DOMParser().parseFromString(html, 'text/html');
			const table = $generateNodesFromDOM(editor, dom).find($isTableNode);

			widths = table?.getColWidths();
		},
		{ discrete: true }
	);
	editor.dispose();

	return widths;
};

test('pasting a table keeps the widths of our own rem export and leaves out the auto columns', () => {
	expect(
		importColWidths(
			'<table><colgroup><col style="width: 12.5rem"><col><col style="width: 6.25rem"></colgroup><tr><td>a</td><td>b</td><td>c</td></tr></table>'
		)
	).toEqual([200, 0, 100]);
});

test('pasting a table reads widths in pt, percentages and the width attribute', () => {
	expect(
		importColWidths(
			'<table><colgroup><col style="width: 75pt"><col width="25%"><col width="120" span="2"></colgroup><tr><td>a</td><td>b</td><td>c</td><td>d</td></tr></table>'
		)
	).toEqual([100, 204, 120, 120]);
});

test('pasting a Word table reads the widths of its first row', () => {
	expect(
		importColWidths(
			'<table><tr><td width="208" style="width: 155.8pt">a</td><td colspan="2">b</td></tr><tr><td>c</td><td>d</td><td>e</td></tr></table>'
		)
	).toEqual([208, 0, 0]);
});

test('pasting a table without widths keeps it auto', () => {
	expect(
		importColWidths(
			'<table><colgroup><col style="width: auto"><col></colgroup><tr><td>a</td><td>b</td></tr></table>'
		)
	).toBeUndefined();
});

test('pasting a table caps its column widths', () => {
	expect(
		importColWidths(
			'<table><colgroup><col style="width: 10000px"><col style="width: 50%"></colgroup><tr><td>a</td><td>b</td></tr></table>'
		)
	).toEqual([5000, 408]);
});

test('the first column width follows the table, for the sticky header column', () => {
	const editor = buildEditorFromExtensions(articleExtension(null, true, null));
	const root = document.createElement('div');
	editor.setRootElement(root);

	let table: TableNode;
	editor.update(
		() => {
			table = $createTableNodeWithDimensions(1, 2, true);
			table.setColWidths([200, 300]);
			$getRoot().append(table);
		},
		{ discrete: true }
	);

	const width = () => root.querySelector('table')!.style.getPropertyValue('--table-first-column');

	expect(width()).toBe('12.5rem');

	editor.update(() => table.setColWidths([0, 300]), { discrete: true });

	expect(width()).toBe('');

	editor.dispose();
});
