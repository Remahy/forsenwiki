<script>
	import { getEditor } from '#lib/components/editor/context.js';
	import { RectangleHorizontalIcon } from '@lucide/svelte';
	import { TABLE_COLUMN_MAX_WIDTH } from '#lib/constants/table.js';

	/**
	 * @typedef {Object} Props
	 * @property {import('@lexical/table').TableNode} selectedTable
	 * @property {import('@lexical/table').TableCellNode} selectedNode
	 */

	/** @type {Props} */
	let { selectedTable, selectedNode } = $props();

	const editor = getEditor();

	let colIndex = $derived.by(() => editor.read(() => selectedNode?.getIndexWithinParent()));

	let currentWidth = $derived.by(() =>
		typeof colIndex === 'number'
			? editor.read(() => selectedTable?.getColWidths()?.[colIndex])
			: undefined
	);

	let width = $derived(currentWidth);

	const onChange = () => {
		if (typeof colIndex !== 'number') {
			return;
		}

		if (!selectedTable) {
			return;
		}

		editor.update(() => {
			let widths = JSON.parse(JSON.stringify(selectedTable.getColWidths() || []));

			if (!widths?.length) {
				const maxCols = selectedTable.getColumnCount();
				widths = new Array(maxCols).fill(undefined);
			}

			const colWidth = Math.min(Math.round(Number(width)), TABLE_COLUMN_MAX_WIDTH);

			// @ts-ignore
			widths[colIndex] = colWidth > 0 ? colWidth : undefined;

			selectedTable?.setColWidths(widths);
		});
	};
</script>

<label title="Column width (px)" class="relative flex min-h-10.5 items-center gap-2">
	<span class="hidden">Width</span>
	<RectangleHorizontalIcon class="absolute left-4" />

	<input
		type="number"
		placeholder="Auto (px)"
		class="input-color h-10 w-full p-0 pl-12 text-sm"
		bind:value={width}
		min={0}
		max={TABLE_COLUMN_MAX_WIDTH}
		onchange={onChange}
	/>
</label>
