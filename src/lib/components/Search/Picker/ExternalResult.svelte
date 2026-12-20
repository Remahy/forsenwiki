<script>
	/**
	 * @typedef {Object} Props
	 * @property {{ url: string }} result
	 */

	/** @type {Props} */
	let { result } = $props();
</script>

<span class="flex min-w-0 flex-col gap-1 p-1">
	<strong>Link to an external site</strong>
	<small class="truncate">{result.url}</small>
</span>
