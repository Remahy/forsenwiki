<script>
	import { getRelativeDate } from '$lib/utils/relativeDate';
	import { getLinkedTitle } from '$lib/api/search';
	import { getPostPath } from '$lib/utils/contentTitle';
	import OpenLink from './OpenLink.svelte';
	import ResultBadges from '../ResultBadges.svelte';

	/**
	 * @typedef {Object} Props
	 * @property {import('$lib/api/search').SearchResult} result
	 * @property {string} [thumbnail]
	 * @property {number} [linkTabIndex]
	 * @property {import('svelte').Snippet} [children]
	 */

	/** @type {Props} */
	let { result, thumbnail, linkTabIndex, children } = $props();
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
	<span class="flex shrink-0 flex-col items-end justify-between gap-1 self-stretch">
		<small>{getRelativeDate(result.createdTimestamp)}</small>
		<OpenLink href={getPostPath(getLinkedTitle(result))} tabindex={linkTabIndex} />
	</span>
</span>
