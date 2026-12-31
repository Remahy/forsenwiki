import { $getRoot, $isElementNode } from 'lexical';
import { $isTableCellNode, $isTableNode, $isTableRowNode } from '@lexical/table';

import { articleExtension } from '#lib/components/editor/config/article.js';
import { EDITOR_IS_READONLY } from '#lib/constants/constants.js';
import { ARTICLE_WIDTH } from '#lib/constants/table.js';
import { $isFloatBlockNode } from '#lib/lexical/custom.js';
import { getYAndEditor } from './headless';
import { withCurrentLayoutV2 } from './layout';
import { diffUpdateUsingStateVectorV2, getStateVectorFromUpdateV2 } from './utils';

/**
 * @param {Array<number | undefined>} percentages
 */
const getTotal = (percentages) => {
	let total = 0;

	for (const percentage of percentages) {
		total += percentage ?? 0;
	}

	return total;
};

/**
 * @param {ReadonlyArray<unknown>} colWidths
 * @returns {Array<number | undefined>}
 */
export const getPercentages = (colWidths) => {
	const percentages = Array.from(colWidths, (width) => {
		const percentage = Number(width);

		return Number.isFinite(percentage) && percentage > 0 ? percentage : undefined;
	});
	const total = getTotal(percentages);

	return total > 100
		? percentages.map((percentage) => percentage && (percentage * 100) / total)
		: percentages;
};

/**
 * @param {number} tableWidth
 * @param {Array<number | undefined>} percentages
 * @param {number} index
 */
const getColumnWidth = (tableWidth, percentages, index) => {
	const total = getTotal(percentages);
	const autoCount = percentages.filter((percentage) => !percentage).length;
	const percentage = percentages[index];

	if (!autoCount) {
		return (tableWidth * (percentage ?? 0)) / total;
	}

	return percentage
		? (tableWidth * percentage) / 100
		: (tableWidth * Math.max(0, 100 - total)) / 100 / autoCount;
};

/**
 * @param {import('lexical').LexicalNode} node
 * @param {number} width
 * @returns {number}
 */
const $convertTableWidths = (node, width) => {
	if ($isFloatBlockNode(node)) {
		const floatWidth = node.getWidth();

		if (typeof floatWidth === 'number') {
			width = floatWidth;
		}
	}

	if (!$isElementNode(node)) {
		return 0;
	}

	if (!$isTableNode(node)) {
		return node
			.getChildren()
			.reduce((count, child) => count + $convertTableWidths(child, width), 0);
	}

	const colWidths = node.getColWidths() ?? [];
	const percentages = getPercentages(colWidths);
	const hasWidths = percentages.some((percentage) => percentage);
	const columns = [
		...percentages,
		...new Array(Math.max(0, node.getColumnCount() - percentages.length)).fill(undefined),
	];

	let count = 0;

	for (const row of node.getChildren()) {
		if (!$isTableRowNode(row)) {
			continue;
		}

		row.getChildren().forEach((cell, index) => {
			if ($isTableCellNode(cell)) {
				count += $convertTableWidths(cell, getColumnWidth(width, columns, index));
			}
		});
	}

	if (hasWidths) {
		// @lexical/y stores a missing width as 0 anyway.
		node.setColWidths(
			percentages.map((percentage) => (percentage ? Math.round((percentage * width) / 100) : 0))
		);
		count++;
	}

	return count;
};

export const $migrateTableWidths = () => $convertTableWidths($getRoot(), ARTICLE_WIDTH);

/**
 * @param {Uint8Array} stateV2
 * @returns {Promise<Uint8Array | null>}
 */
export async function migrateTableWidths(stateV2) {
	const article = getYAndEditor(
		articleExtension(null, EDITOR_IS_READONLY, null),
		withCurrentLayoutV2(stateV2)
	);

	try {
		let count = 0;

		article.editor.update(
			() => {
				count = $migrateTableWidths();
			},
			{ discrete: true }
		);

		if (!count) {
			return null;
		}

		return diffUpdateUsingStateVectorV2(
			await article.encodeV2(),
			getStateVectorFromUpdateV2(stateV2)
		);
	} finally {
		article.dispose();
	}
}
