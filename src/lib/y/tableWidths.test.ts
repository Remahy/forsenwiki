import { expect, test } from 'vitest';
import { uint8ArrayToBase64 } from 'uint8array-extras';
import { $getRoot, $isElementNode, type LexicalNode } from 'lexical';
import {
	$createTableNodeWithDimensions,
	$isTableNode,
	type TableCellNode,
	type TableNode,
	type TableRowNode,
} from '@lexical/table';

import { articleExtension } from '#lib/components/editor/config/article.js';
import { EDITOR_IS_READONLY } from '#lib/constants/constants.js';
import { $createFloatBlockNode } from '#lib/lexical/custom.js';
import { readState, seedState } from './headless';
import { mergePostUpdatesV2 } from './utils';
import { ARTICLE_WIDTH } from '#lib/constants/table.js';
import { getPercentages, migrateTableWidths } from './tableWidths';
import { $write } from '#lib/yjs/legacy.fixtures.ts';
import { toHTMLWorker } from '../../../worker/toHTML/toHTML.js';

const config = () => articleExtension(null, EDITOR_IS_READONLY, null);

const $createTable = (colWidths: Array<number | undefined>, rows = 1) => {
	const table = $createTableNodeWithDimensions(rows, colWidths.length, false);
	table.setColWidths(colWidths as number[]);
	return table;
};

const $getCell = (table: TableNode, index: number) =>
	(table.getFirstChild() as TableRowNode).getChildAtIndex(index) as TableCellNode;

const $getTables = (node: LexicalNode = $getRoot()): TableNode[] => [
	...($isTableNode(node) ? [node] : []),
	...($isElementNode(node) ? node.getChildren().flatMap((child) => $getTables(child)) : []),
];

const migrate = async (state: Uint8Array) => {
	const update = await migrateTableWidths(state);

	return update && mergePostUpdatesV2([state, update] as never);
};

const getColWidths = (state: Uint8Array) =>
	readState(config(), state, () => $getTables().map((table) => table.getColWidths()));

test('percentages become px of the article column, or of the float block a table is in', async () => {
	const state = seedState(config(), () => {
		const float = $createFloatBlockNode({ float: 'right', width: 300 });
		float.append($createTable([40, 60]));
		$getRoot().append($createTable([10, undefined, 20]), float);
	});

	expect(getColWidths((await migrate(state))!)).toEqual([
		[82, 0, 163],
		[120, 180],
	]);
});

test('a table in a cell is converted against the width that column had', async () => {
	const state = seedState(config(), () => {
		const outer = $createTable([30, undefined]);
		$getCell(outer, 1).append($createTable([50, 50]));
		$getCell(outer, 0).append($createTable([25, 75]));
		$getRoot().append(outer);
	});

	// The auto column gets the 70% the other one leaves.
	const autoColumn = ARTICLE_WIDTH * 0.7;
	const firstColumn = ARTICLE_WIDTH * 0.3;

	expect(getColWidths((await migrate(state))!)).toEqual([
		[245, 0],
		[Math.round(firstColumn * 0.25), Math.round(firstColumn * 0.75)],
		[Math.round(autoColumn * 0.5), Math.round(autoColumn * 0.5)],
	]);
});

test('a total above 100% is scaled down to 100%', async () => {
	const state = seedState(config(), () => {
		const float = $createFloatBlockNode({ float: 'left', width: 500 });
		float.append($createTable([500]));
		$getRoot().append(float);
	});

	expect(getColWidths((await migrate(state))!)).toEqual([[500]]);
});

test('a post without table widths needs no update', async () => {
	const state = seedState(config(), () => {
		$write('no tables')();
		$getRoot().append($createTable([undefined, undefined]));
	});

	expect(await migrateTableWidths(state)).toBeNull();
});

test('widths the old text input stored that never rendered are left auto', () => {
	expect(getPercentages(['40', '', 'abc', '40%', 0, -5, null, 20])).toEqual([
		40,
		undefined,
		undefined,
		undefined,
		undefined,
		undefined,
		undefined,
		20,
	]);
});

test('an old revision is rendered with its percentages as px', async () => {
	const update = uint8ArrayToBase64(
		seedState(config(), () => $getRoot().append($createTable([50, 50])))
	);

	const old = await toHTMLWorker({ config: 'article', update, hasPercentWidths: true });
	const current = await toHTMLWorker({ config: 'article', update });

	expect(old.html).toContain('width: 25.5rem');
	expect(current.html).toContain('width: 3.125rem');
});
