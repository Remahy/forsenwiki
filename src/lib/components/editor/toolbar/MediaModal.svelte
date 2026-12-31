<script>
	import { XIcon } from '@lucide/svelte';
	import { modal } from '#lib/stores/modal.js';
	import Button from '#lib/components/Button.svelte';
	import ToggleButtons from '#lib/components/ToggleButtons.svelte';

	/**
	 * @typedef {'browse' | 'upload'} Source
	 */

	/**
	 * @typedef {Object} Props
	 * @property {string} title
	 * @property {Source} source
	 * @property {string} [saveLabel]
	 * @property {boolean} [isSaveDisabled]
	 * @property {() => void} onsave
	 * @property {import('svelte').Snippet} browse
	 * @property {import('svelte').Snippet} upload
	 * @property {import('svelte').Snippet} details
	 */

	/** @type {Props} */
	let {
		title,
		source = $bindable('browse'),
		saveLabel = 'Save',
		isSaveDisabled = false,
		onsave,
		browse,
		upload,
		details,
	} = $props();

	const SOURCE_OPTIONS = [
		{ value: 'browse', label: 'Browse wiki' },
		{ value: 'upload', label: 'Upload new' },
	];

	const cancel = () => {
		$modal.isOpen = false;
	};
</script>

<div class="modal-color pointer-events-auto relative p-0">
	<header class="forsen-wiki-theme-border flex items-center justify-between border-b p-6">
		<h1 class="text-xl font-semibold lg:text-2xl">{title}</h1>
		<Button class="ml-auto inline-flex items-center rounded-lg" on:click={cancel}>
			<XIcon />
		</Button>
	</header>

	<main class="forsen-wiki-theme-border grid gap-6 border-b p-6 md:grid-cols-[minmax(0,1fr)_18rem]">
		<div class="flex min-w-0 flex-col gap-4">
			<ToggleButtons
				options={SOURCE_OPTIONS}
				bind:value={source}
				label="Source"
				buttonClass="flex-1"
			/>

			{#if source === 'browse'}
				{@render browse()}
			{:else}
				{@render upload()}
			{/if}
		</div>

		<aside class="flex min-w-0 flex-col gap-4">
			{@render details()}
		</aside>
	</main>

	<footer class="flex items-center justify-end gap-2 p-6">
		<Button on:click={cancel}>Cancel</Button>
		<Button on:click={onsave} disabled={isSaveDisabled}>{saveLabel}</Button>
	</footer>
</div>
