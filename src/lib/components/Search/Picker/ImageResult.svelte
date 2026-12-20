<script>
	import { getImageCacheURL } from '$lib/utils/getImageCacheURL';
	import { getRelativeDate } from '$lib/utils/relativeDate';
	import { NSFW_BADGE } from '../badges';
	import Badge from '$lib/components/Badge.svelte';

	/**
	 * @typedef {Object} Props
	 * @property {import('$lib/api/search').SearchResult} result
	 */

	/** @type {Props} */
	let { result } = $props();
</script>

<span class="relative flex flex-col overflow-hidden">
	<span class="bg-dark flex aspect-square items-center justify-center overflow-hidden bg-slate-200">
		<img
			src={getImageCacheURL(result.title, { width: 240, quality: 'low' }).toString()}
			alt=""
			loading="lazy"
			class="size-full object-cover {result.isNSFW ? 'media-blur' : ''}"
		/>
	</span>
	<span class="flex min-w-0 flex-col gap-0.5 p-2">
		<strong class="truncate text-xs" title={result.rawTitle}>{result.rawTitle}</strong>
		<small>{getRelativeDate(result.createdTimestamp)}</small>
	</span>
	{#if result.isNSFW}
		<span class="absolute top-1 left-1">
			<Badge class={NSFW_BADGE.color}>{NSFW_BADGE.label}</Badge>
		</span>
	{/if}
</span>
