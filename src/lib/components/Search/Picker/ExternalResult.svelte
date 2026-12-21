<script>
	import OpenLink from './OpenLink.svelte';

	/**
	 * @typedef {Object} Props
	 * @property {{ url: string }} result
	 * @property {number} [linkTabIndex]
	 */

	/** @type {Props} */
	let { result, linkTabIndex } = $props();
</script>

<span class="flex items-end gap-3 p-1">
	<span class="flex min-w-0 grow flex-col gap-1">
		<strong>Link to an external site</strong>
		<small class="truncate">{result.url}</small>
	</span>
	<OpenLink href={result.url} tabindex={linkTabIndex} />
</span>
