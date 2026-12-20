<script>
	/**
	 * @typedef {Object} Props
	 * @property {string | undefined} value
	 * @property {() => void} [onchange]
	 */

	/** @type {Props} */
	let { value = $bindable(), onchange } = $props();
</script>

<label class="flex flex-col gap-2">
	<strong>Alt text</strong>
	<input class="input-color rounded-sm p-2" {onchange} bind:value />
</label>
