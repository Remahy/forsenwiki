<script>
	import { $getSelection as getSelection, $isRangeSelection as isRangeSelection } from 'lexical';
	import { $isTableCellNode as isTableCellNode, $isTableNode as isTableNode } from '@lexical/table';
	import { getEditor } from '#lib/components/editor/context.js';

	import Row from './Row/index.svelte';
	import Column from './Column/index.svelte';
	import Cell from './Cell/index.svelte';

	/**
	 * @type {{ selectedNode: LexicalNode | null }}
	 */
	let { selectedNode = null } = $props();

	/** @type {import('@lexical/table').TableNode | null} */
	let selectedTable = $state(null);

	/** @type {import('@lexical/table').TableCellNode | null} */
	let selectedCell = $state(null);

	const editor = getEditor();

	const updateToolbar = () => {
		editor.read(() => {
			if (!selectedNode) {
				selectedTable = null;
				return;
			}

			if (!selectedNode.isAttached()) {
				return;
			}

			const parents = selectedNode.getParents();

			const closestParentTable = parents.find((node) => isTableNode(node));
			if (!closestParentTable) {
				selectedTable = null;
				return;
			}

			selectedTable = closestParentTable;

			if (isTableCellNode(selectedNode)) {
				selectedCell = selectedNode;
				return;
			}

			const cellIndex = parents.findIndex((node) => isTableCellNode(node));

			if (cellIndex > 1) {
				selectedTable = null;
				selectedCell = null;
				return;
			}

			const selection = getSelection();

			if (isRangeSelection(selection)) {
				selectedCell = /** @type {import('@lexical/table').TableCellNode} */ (parents[cellIndex]);
			} else {
				selectedCell = null;
			}
		});
	};

	$effect(() => {
		updateToolbar();
		// This is to re-run updateToolbar when selectedNode is changed.
		// eslint-disable-next-line @typescript-eslint/no-unused-expressions
		() => [selectedNode];
	});
</script>

{#if selectedTable && selectedNode}
	<Row {selectedTable} {selectedNode} />

	{#if selectedCell}
		<Column {selectedTable} selectedNode={selectedCell} />
		<Cell {selectedTable} selectedNode={selectedCell} />
	{/if}
{/if}
