import { expect, test } from 'vitest';
import { $getRoot } from 'lexical';
import { buildEditorFromExtensions } from '@lexical/extension';
import { HeadlessExtension } from '@lexical/headless';
import { $createTableNodeWithDimensions, type TableNode } from '@lexical/table';

import { articleExtension } from '../config/article';
import { EDITOR_IS_EDITABLE } from '#lib/constants/constants.js';
import { adjustTables } from './tables';

const adjust = (colWidths: unknown[]) => {
	const editor = buildEditorFromExtensions(
		HeadlessExtension,
		articleExtension(null, EDITOR_IS_EDITABLE, null)
	);

	editor.update(
		() => {
			const table = $createTableNodeWithDimensions(1, colWidths.length, false);
			table.setColWidths(colWidths as number[]);
			$getRoot().append(table);
		},
		{ discrete: true }
	);

	adjustTables(editor);

	const widths = editor.read(() => ($getRoot().getFirstChild() as TableNode).getColWidths());
	editor.dispose();

	return widths;
};

test('submitted column widths are rounded and capped, and invalid ones become auto', () => {
	expect(adjust([120.4, 99999, -5, 'wide', undefined])).toEqual([120, 5000, 0, 0, 0]);
});

test('a table with only invalid widths has none', () => {
	expect(adjust([-1, NaN])).toBeUndefined();
});

test('valid widths are left as they are', () => {
	expect(adjust([200, 0, 300])).toEqual([200, 0, 300]);
});
