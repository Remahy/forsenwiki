<script>
	import ResultRow from './ResultRow.svelte';

	/**
	 * @typedef {Object} Props
	 * @property {import('$lib/api/search').SearchResult} result
	 */

	/** @type {Props} */
	let { result } = $props();
</script>

<ResultRow {result}>
	{#if result.html?.text}
		<small class="line-clamp-2">{result.html.text}</small>
	{/if}
</ResultRow>
