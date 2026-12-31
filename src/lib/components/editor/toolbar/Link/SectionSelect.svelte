<script>
	import { readPost } from '#lib/api/posts/index.js';
	import { getHeadings } from '#lib/components/ToC/getHeadings.js';
	import Select from '#lib/components/Select.svelte';
	import Spinner from '#lib/components/Spinner.svelte';

	/**
	 * @typedef {Object} Props
	 * @property {string} title
	 * @property {string} value
	 * @property {(value: string) => void} onchange
	 * @property {string} [class]
	 */

	/** @type {Props} */
	let { title, value, onchange, class: className = '' } = $props();

	/** @type {Array<{ label: string, id: string }>} */
	let headings = $state([]);
	let isLoading = $state(false);

	$effect(() => {
		const controller = new AbortController();
		isLoading = true;
		headings = [];

		(async () => {
			try {
				const res = await readPost({ postTitle: title });
				if (!res || res.status !== 200) {
					return;
				}

				const { html } = await res.json();
				const article = new DOMParser().parseFromString(`<main>${html}</main>`, 'text/html');

				if (!controller.signal.aborted) {
					headings = getHeadings(article.body).map(({ id, textContent }) => ({
						id,
						label: textContent ?? '',
					}));
				}
			} catch (error) {
				console.error(error);
			} finally {
				if (!controller.signal.aborted) {
					isLoading = false;
				}
			}
		})();

		return () => controller.abort();
	});
</script>

{#if isLoading}
	<div><Spinner size="16" /></div>
{:else if headings.length}
	<label class="flex flex-col gap-2 {className}">
		<strong>Section (optional)</strong>
		<Select
			title="Section"
			class="input-color w-full rounded-sm p-2"
			{value}
			onchange={(/** @type {{ currentTarget: HTMLSelectElement }} */ event) =>
				onchange(event.currentTarget.value)}
		>
			<option value="">Top of the page</option>
			{#each headings as heading (heading.id)}
				<option value={heading.id}>{heading.label}</option>
			{/each}
		</Select>
	</label>
{/if}
