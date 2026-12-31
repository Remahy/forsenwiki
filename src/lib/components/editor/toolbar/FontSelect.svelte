<script>
	import { onMount } from 'svelte';
	import { TypeIcon } from '@lucide/svelte';
	import {
		$isNodeSelection as isNodeSelection,
		$getSelection as getSelection,
		$isRangeSelection as isRangeSelection,
		mergeRegister,
	} from 'lexical';
	import {
		$patchStyleText as patchStyleText,
		$getSelectionStyleValueForProperty as getSelectionStyleValueForProperty,
	} from '@lexical/selection';
	import { getEditor } from '#lib/components/editor/context.js';

	import ToolbarSelect from './ToolbarSelect.svelte';
	import { TEXT_CONSTANTS } from '#lib/constants/text.js';

	/** @type {{ isCompact?: boolean }} */
	let { isCompact = false } = $props();

	const { FONTFAMILIES } = TEXT_CONSTANTS;
	const validValues = Object.values(FONTFAMILIES);

	/** @type {HTMLSelectElement | null} */
	let fontElement = $state(null);

	let currentFont = $state('');

	let editor = $derived(getEditor?.());

	/** @param {Event} e */
	const font = (e) => {
		/** @type {HTMLSelectElement} */
		const target = /** @type {any} */ (e.target);
		if (target) {
			// This is only used as a placeholder, don't action on it.
			if (target.value === 'mixed') {
				return;
			}

			/** @type {validValues[any]} */
			const value = /** @type {any} */ (target.value);

			editor.update(() => {
				const selection = getSelection();
				if (selection !== null) {
					if (!validValues.includes(value)) {
						patchStyleText(selection, { ['font-family']: null });
						return;
					}

					patchStyleText(selection, { ['font-family']: value });
				}
			});
		}
	};

	const updateToolbar = () => {
		editor.read(() => {
			const selection = getSelection();

			if (!isRangeSelection(selection)) {
				return;
			}

			if (selection !== null && !isNodeSelection(selection)) {
				const value = getSelectionStyleValueForProperty(selection, 'font-family', 'default');

				if (value === '' && !selection.isCollapsed()) {
					currentFont = 'mixed';
					return;
				} else if (value === 'default') {
					currentFont = '';
					return;
				}

				currentFont = value;
			}
		});
	};

	onMount(() => {
		updateToolbar();

		return mergeRegister(
			editor.registerUpdateListener(() => {
				updateToolbar();
			})
		);
	});
</script>

<ToolbarSelect
	icon={TypeIcon}
	title="Font family"
	{isCompact}
	bind:ref={fontElement}
	onchange={font}
	bind:value={currentFont}
	onclick={() => fontElement?.dispatchEvent(new Event('change'))}
>
	<option value="mixed" hidden>Mixed</option>
	<option value="" class="font-sans text-lg">Default font</option>
	<option value="monospace" class="font-mono text-lg">Monospace</option>
	<option value="Comic Neue" class="font-dyslexic text-lg">Comic Neue</option>
</ToolbarSelect>
