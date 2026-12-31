<script>
	import ResultRow from './ResultRow.svelte';

	/**
	 * @typedef {Object} Props
	 * @property {import('#lib/api/search/index.js').SearchResult} result
	 * @property {number} [linkTabIndex]
	 */

	/** @type {Props} */
	let { result, linkTabIndex } = $props();
</script>

<ResultRow {result} {linkTabIndex}>
	{#if result.html?.text}
		<small class="line-clamp-2">{result.html.text}</small>
	{/if}
</ResultRow>
