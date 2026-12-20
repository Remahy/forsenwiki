<script>
	import Link from '$lib/components/Link.svelte';

	/**
	 * @typedef {Object} Props
	 * @property {string} href
	 * @property {number} [tabindex]
	 */

	/** @type {Props} */
	let { href, tabindex = -1 } = $props();
</script>

<Link
	{href}
	{tabindex}
	target="_blank"
	rel="noopener noreferrer"
	title="Open in a new tab"
	class="text-sm"
	onclick={(/** @type {MouseEvent} */ event) => event.stopPropagation()}>Open</Link
>
