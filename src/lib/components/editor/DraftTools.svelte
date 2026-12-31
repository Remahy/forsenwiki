<script>
	import { Trash2Icon } from '@lucide/svelte';
	import Spinner from '#lib/components/Spinner.svelte';
	import PageTools from '#lib/components/PageTools.svelte';
	import ToolButton from '#lib/components/ToolButton.svelte';
	import { modal } from '#lib/stores/modal.js';
	import ImageFixerModal from './ImageFixer/ImageFixerModal.svelte';

	/** @type {{ editor: LexicalEditor | undefined, isResetDisabled: boolean, isLoading: boolean, onReset: () => void }} */
	let { editor, isResetDisabled, isLoading, onReset } = $props();

	let isConfirming = $state(false);

	const confirmReset = () => {
		isConfirming = true;

		// Lets the spinner paint before confirm() blocks.
		setTimeout(() => {
			if (confirm('This will delete your local draft edit. Are you sure?')) {
				onReset();
			}

			isConfirming = false;
		});
	};
</script>

<PageTools isCacheBustable={false}>
	{#if editor}
		<ToolButton onclick={() => modal.set({ isOpen: true, component: ImageFixerModal, editor })}
			>View local draft images</ToolButton
		>
	{/if}
	<ToolButton disabled={isResetDisabled} onclick={confirmReset}>
		{#if isLoading || isConfirming}
			<Spinner size={16} />
		{:else}
			<Trash2Icon size={16} />
		{/if}
		Reset draft cache
	</ToolButton>
</PageTools>
