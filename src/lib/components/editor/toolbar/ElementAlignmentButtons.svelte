<script>
	import { onMount } from 'svelte';
	import { COMMAND_PRIORITY_CRITICAL, FORMAT_ELEMENT_COMMAND, mergeRegister } from 'lexical';
	import { getEditor } from '$lib/components/editor/context';

	import { ELEMENT_CONSTANTS } from '$lib/constants/element';
	import { getSelectedElements } from '$lib/components/editor/utils/getSelection';
	import { alignmentIcons } from '$lib/constants/blockTypeIcons';
	import { keepEditorFocus } from '$lib/components/editor/utils/keepEditorFocus';
	import EditorButton from './EditorButton.svelte';

	const { ALIGNMENT } = ELEMENT_CONSTANTS;
	const alignmentOptions = /** @type {[keyof typeof ALIGNMENT, string][]} */ (
		Object.entries(ALIGNMENT)
	);

	/** @type {string | null} */
	let currentAlignment = $state(null);

	let editor = $derived(getEditor?.());

	/** @param {keyof typeof ALIGNMENT} value */
	const align = (value) => {
		// Clicking the active alignment again goes back to the default.
		editor.dispatchCommand(FORMAT_ELEMENT_COMMAND, value === currentAlignment ? '' : value);
	};

	const updateToolbar = () => {
		editor.read(() => {
			const nodes = getSelectedElements();
			const formats = [...new Set(nodes.map((node) => node.getFormatType()))];
			currentAlignment = formats.length === 1 ? formats[0] : null;
		});
	};

	onMount(() => {
		return mergeRegister(
			editor.registerUpdateListener(() => {
				updateToolbar();
			}),

			editor.registerCommand(
				FORMAT_ELEMENT_COMMAND,
				(format) => {
					const nodes = getSelectedElements();
					for (const node of nodes) {
						if (node !== null) {
							node.setFormat(format);
						}
					}
					return true;
				},
				COMMAND_PRIORITY_CRITICAL
			)
		);
	});
</script>

<div class="flex items-center gap-1 pl-2" role="group" aria-label="Align text and blocks">
	{#each alignmentOptions as [value, title] (value)}
		{@const Icon = alignmentIcons[value]}
		<EditorButton
			{title}
			on:click={() => align(value)}
			onmousedown={keepEditorFocus}
			isActive={currentAlignment === value}
		>
			<Icon size="16" />
		</EditorButton>
	{/each}
</div>
