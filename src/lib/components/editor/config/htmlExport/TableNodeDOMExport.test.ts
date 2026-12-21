import { expect, test } from 'vitest';
import { $getRoot } from 'lexical';
import { buildEditorFromExtensions } from '@lexical/extension';
import { HeadlessExtension } from '@lexical/headless';
import { $generateHtmlFromNodes } from '@lexical/html';
import { $createTableNodeWithDimensions } from '@lexical/table';

import { articleExtension } from '../article';
import { EDITOR_IS_READONLY } from '$lib/constants/constants';

test('column widths are exported in px, columns without one stay auto', () => {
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
		'200px',
		'',
		'100px',
	]);
});
