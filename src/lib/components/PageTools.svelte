<script>
	import ToolButton from '$lib/components/ToolButton.svelte';

	/** @type {{ apiRequests?: Array<{ label: string, href: string }>, isCacheBustable?: boolean, children?: import('svelte').Snippet }} */
	let { apiRequests = [], isCacheBustable = true, children } = $props();
</script>

<footer class="article-footer-color p-4">
	<details>
		<summary class="cursor-pointer"><span class="font-bold">Tools</span></summary>

		<div class="flex flex-wrap gap-x-4">
			{#if isCacheBustable}
				<ToolButton
					title="Reparses the HTML."
					onclick={() => (window.location.search = 'cachebust')}>Cache bust HTML</ToolButton
				>
			{/if}
			{#each apiRequests as { label, href } (href)}
				<ToolButton {href}>{label}</ToolButton>
			{/each}
			{@render children?.()}
		</div>
	</details>
</footer>
