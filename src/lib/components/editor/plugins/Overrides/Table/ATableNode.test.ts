import { expect, test } from 'vitest';
import { $getRoot } from 'lexical';
import { buildEditorFromExtensions } from '@lexical/extension';
import { $createTableNodeWithDimensions } from '@lexical/table';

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

	expect(table().closest('.overflow-x-auto')).not.toBeNull();
	expect(table().style.minWidth).toBe('31.25rem');

	editor.update(() => float.setFloat('right'), { discrete: true });

	expect(table().closest('.overflow-x-auto')).toBeNull();
	expect(table().style.minWidth).toBe('');

	editor.update(() => float.setFloat('clear'), { discrete: true });

	expect(table().closest('.overflow-x-auto')).not.toBeNull();

	editor.dispose();
});
