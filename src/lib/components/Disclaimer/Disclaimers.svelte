<script>
	import { DISCLAIMER_TAGS } from '#lib/constants/constants.js';
	import Satire from './Satire.svelte';
	import NSFW from './NSFW.svelte';

	/** @type {{ tags: string[], pageName?: string, children?: import('svelte').Snippet }} */
	let { tags, pageName, children } = $props();

	let isNSFWAccepted = $state(false);
</script>

{#if tags.includes(DISCLAIMER_TAGS.SATIRE)}
	<Satire {pageName} />
{/if}

{#if tags.includes(DISCLAIMER_TAGS.NSFW) && !isNSFWAccepted}
	<NSFW onAccept={children && (() => (isNSFWAccepted = true))} />
{:else}
	{@render children?.()}
{/if}
