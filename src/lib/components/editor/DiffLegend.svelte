<script>
	/** @type {{ class?: string }} */
	let { class: className = '' } = $props();
</script>

<p class="flex flex-wrap items-center gap-2 text-xs {className}">
	<span class="font-bold">Legend:</span>
	<span class="p-1 text-red-500 outline">
		<span class="font-bold">Red:</span> Deleted &#40;-&#41;
	</span>
	<span class="p-1 text-orange-500 outline outline-dashed dark:text-orange-300">
		<span class="font-bold">Orange:</span> Modified &#40;~&#41;
	</span>
	<span class="p-1 text-green-500 outline">
		<span class="font-bold">Green:</span> Added &#40;+&#41;
	</span>
</p>
