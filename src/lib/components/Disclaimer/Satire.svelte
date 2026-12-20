<script>
	import Box from '../Box.svelte';

	/** @type {{ pageName?: string }} */
	let { pageName = 'article' } = $props();
</script>

<Box class="bg-yellow-300/75! p-4 text-black" role="note">
	<p class="m-0">This {pageName} is marked as satire.</p>
</Box>
