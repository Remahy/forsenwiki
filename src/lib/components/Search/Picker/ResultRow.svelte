<script>
	import { getRelativeDate } from '$lib/utils/relativeDate';
	import ResultBadges from '../ResultBadges.svelte';

	/**
	 * @typedef {Object} Props
	 * @property {import('$lib/api/search').SearchResult} result
	 * @property {string} [thumbnail]
	 * @property {import('svelte').Snippet} [children]
	 */

	/** @type {Props} */
	let { result, thumbnail, children } = $props();
</script>

<span class="flex items-start gap-3 p-1">
	{#if thumbnail}
		<img src={thumbnail} alt="" loading="lazy" class="size-12 shrink-0 rounded-sm object-cover" />
	{/if}
	<span class="flex min-w-0 grow flex-col gap-1">
		<span class="flex flex-wrap gap-1">
			<ResultBadges {result} />
		</span>
		<strong class="truncate">{result.rawTitle}</strong>
		{@render children?.()}
	</span>
	<small class="shrink-0">{getRelativeDate(result.createdTimestamp)}</small>
</span>
