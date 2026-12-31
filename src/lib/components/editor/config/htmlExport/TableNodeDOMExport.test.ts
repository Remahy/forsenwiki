import { expect, test } from 'vitest';
import { $getRoot } from 'lexical';
import { buildEditorFromExtensions } from '@lexical/extension';
import { HeadlessExtension } from '@lexical/headless';
import { $generateHtmlFromNodes } from '@lexical/html';
import { $createTableNodeWithDimensions } from '@lexical/table';

import { articleExtension } from '../article';
import { EDITOR_IS_READONLY } from '#lib/constants/constants.js';
import { $createFloatBlockNode } from '#lib/lexical/custom.js';

test('column widths are exported in rem, columns without one stay auto', () => {
	const editor = buildEditorFromExtensions(
		HeadlessExtension,
		articleExtension(null, EDITOR_IS_READONLY, null)
	);
	editor.update(
		() => {
			const table = $createTableNodeWithDimensions(1, 3, false);
			table.setColWidths([200, undefined as unknown as number, 100]);
			$getRoot().append(table);
		},
		{ discrete: true }
	);

	const html = editor.read(() => $generateHtmlFromNodes(editor, null));
	const dom = new DOMParser().parseFromString(html, 'text/html');

	expect([...dom.querySelectorAll('col')].map((col) => col.style.width)).toEqual([
		'12.5rem',
		'',
		'6.25rem',
	]);
	expect(dom.querySelector('table')!.style.minWidth).toBe('18.75rem');
});

const exportTableInFloat = (float: 'none' | 'right') => {
	const editor = buildEditorFromExtensions(
		HeadlessExtension,
		articleExtension(null, EDITOR_IS_READONLY, null)
	);
	editor.update(
		() => {
			const table = $createTableNodeWithDimensions(1, 2, false);
			table.setColWidths([200, 300]);
			$getRoot().append($createFloatBlockNode({ float, width: 400 }).append(table));
		},
		{ discrete: true }
	);

	const html = editor.read(() => $generateHtmlFromNodes(editor, null));

	return new DOMParser().parseFromString(html, 'text/html').querySelector('table')!;
};

test('a table in a block that does not float keeps its widths and scrolls', () => {
	const table = exportTableInFloat('none');

	expect(table.style.minWidth).toBe('31.25rem');
	expect(table.closest('.overflow-x-auto')).not.toBeNull();
});

test('a table in a floating block can still shrink', () => {
	const table = exportTableInFloat('right');

	expect(table.style.minWidth).toBe('');
	expect(table.closest('.overflow-x-auto')).toBeNull();
});
