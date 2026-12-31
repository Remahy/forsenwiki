<script>
	import { getImageCacheURL } from '#lib/utils/getImageCacheURL.js';
	import ResultRow from './ResultRow.svelte';

	/**
	 * @typedef {Object} Props
	 * @property {import('#lib/api/search/index.js').SearchResult} result
	 * @property {number} [linkTabIndex]
	 */

	/** @type {Props} */
	let { result, linkTabIndex } = $props();

	const thumbnail = $derived(
		result.fileType === 'image' && !result.isNSFW
			? getImageCacheURL(result.title, { width: 96, quality: 'low' }).toString()
			: undefined
	);
	const otherArticleCount = $derived(
		result.usedIn ? result.usedIn.total - result.usedIn.articles.length : 0
	);
</script>

<ResultRow {result} {thumbnail} {linkTabIndex}>
	{#if result.usedIn}
		<small class="truncate">
			Used in {result.usedIn.articles.map(({ rawTitle }) => rawTitle).join(', ')}{otherArticleCount
				? ` and ${otherArticleCount} more`
				: ''}
		</small>
	{/if}
	{#if result.wikis}
		<small class="truncate">{result.wikis.join(', ')}</small>
	{/if}
</ResultRow>
