import { $dfsIterator } from '@lexical/utils';
import { $isTableNode } from '@lexical/table';

import { TABLE_COLUMN_MAX_WIDTH } from '#lib/constants/table.js';

/**
 * @param {unknown} width
 */
const getValidWidth = (width) =>
	typeof width === 'number' && Number.isFinite(width) && width > 0
		? Math.min(Math.round(width), TABLE_COLUMN_MAX_WIDTH)
		: 0;

/**
 * @param {LexicalEditor} editor
 */
export const adjustTables = (editor) => {
	editor.update(
		() => {
			for (const { node: table } of $dfsIterator()) {
				if (!$isTableNode(table)) {
					continue;
				}

				const colWidths = table.getColWidths();
				const widths = colWidths?.map(getValidWidth);

				if (widths?.some((width, index) => width !== colWidths?.[index])) {
					table.setColWidths(widths.some(Boolean) ? widths : undefined);
				}
			}
		},
		{ discrete: true }
	);
};
