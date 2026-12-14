<script>
	/* eslint-disable svelte/no-navigation-without-resolve */
	import CacheBustButton from '$lib/components/CacheBustButton.svelte';

	/** @type {{ apiRequests: Array<{ label: string, href: string }>, isCacheBustable?: boolean, children?: import('svelte').Snippet }} */
	let { apiRequests, isCacheBustable = true, children } = $props();
</script>

<footer class="article-footer-color p-4">
	<details>
		<summary class="cursor-pointer"><span class="font-bold">Tools</span></summary>

		<div class="flex flex-wrap gap-x-4">
			{#if isCacheBustable}
				<CacheBustButton />
			{/if}
			{#each apiRequests as { label, href } (href)}
				<a class="button mt-2 p-1! text-xs" {href}>{label}</a>
			{/each}
			{@render children?.()}
		</div>
	</details>
</footer>
