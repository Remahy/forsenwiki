<script>
	import { getImageCacheURL } from '#lib/utils/getImageCacheURL.js';
	import { getRelativeDate } from '#lib/utils/relativeDate.js';
	import { NSFW_BADGE } from '../badges';
	import Badge from '#lib/components/Badge.svelte';
	import { getResultLink } from '#lib/api/search/index.js';
	import OpenLink from './OpenLink.svelte';

	/**
	 * @typedef {Object} Props
	 * @property {import('#lib/api/search/index.js').SearchResult} result
	 * @property {number} [linkTabIndex]
	 */

	/** @type {Props} */
	let { result, linkTabIndex } = $props();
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
		<span class="flex items-baseline justify-between gap-2">
			<strong class="truncate text-xs" title={result.rawTitle}>{result.rawTitle}</strong>
			<OpenLink href={getResultLink(result)} tabindex={linkTabIndex} />
		</span>
		<small>{getRelativeDate(result.createdTimestamp)}</small>
		{#if result.wikis}
			<small class="truncate" title={result.wikis.join(', ')}>{result.wikis.join(', ')}</small>
		{/if}
	</span>
	{#if result.isNSFW}
		<span class="absolute top-1 left-1">
			<Badge class={NSFW_BADGE.color}>{NSFW_BADGE.label}</Badge>
		</span>
	{/if}
</span>
