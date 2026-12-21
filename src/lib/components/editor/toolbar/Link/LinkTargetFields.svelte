<script>
	import SectionSelect from './SectionSelect.svelte';
	import { getTargetUrl } from './linkTarget';

	/**
	 * @typedef {Object} Props
	 * @property {import('./linkTarget').LinkTarget} target
	 * @property {string} section
	 * @property {(value: string) => void} onsectionchange
	 */

	/** @type {Props} */
	let { target, section, onsectionchange } = $props();

	const url = $derived(getTargetUrl(target, section));
</script>

<div class="flex flex-wrap items-end gap-4">
	<div class="flex min-w-0 grow basis-60 flex-col gap-2">
		<strong>Links to</strong>
		<span class="forsen-wiki-theme-border truncate rounded-sm border p-2" title={url}>{url}</span>
	</div>

	{#if target.title}
		<SectionSelect
			title={target.title}
			value={section}
			onchange={onsectionchange}
			class="grow basis-60"
		/>
	{/if}
</div>
