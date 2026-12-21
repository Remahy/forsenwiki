<script>
	import Badge from '$lib/components/Badge.svelte';
	import { CONTENT_TYPE_BADGES, NSFW_BADGE, SEARCH_TYPE_BADGES } from './badges';

	/**
	 * @typedef {Object} Props
	 * @property {{ type?: keyof typeof SEARCH_TYPE_BADGES, fileType?: keyof typeof CONTENT_TYPE_BADGES, isNSFW?: boolean }} result
	 */

	/** @type {Props} */
	let { result } = $props();

	const badge = $derived(SEARCH_TYPE_BADGES[result.type ?? 'article']);
	const contentType = $derived(result.fileType && CONTENT_TYPE_BADGES[result.fileType]);
</script>

<Badge class={badge.color}>{badge.label}</Badge>
{#if contentType}
	<Badge icon={contentType.icon}>{contentType.label}</Badge>
{/if}
{#if result.isNSFW}
	<Badge class={NSFW_BADGE.color}>{NSFW_BADGE.label}</Badge>
{/if}
