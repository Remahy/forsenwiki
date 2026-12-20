<script>
	import { Link2Icon } from '@lucide/svelte';
	import Button from '$lib/components/Button.svelte';
	import ArticleResult from './ArticleResult.svelte';
	import ContentResult from './ContentResult.svelte';
	import ExternalResult from './ExternalResult.svelte';
	import SearchPicker from './SearchPicker.svelte';
	import { createPagedSearch } from './pagedSearch.svelte';
	import { getExternalUrl } from './externalUrl';

	/**
	 * @typedef {import('$lib/api/search').SearchResult} SearchResult
	 * @typedef {{ type: 'external', id: 'external', url: string }} ExternalOption
	 */

	/**
	 * @typedef {Object} Props
	 * @property {string} query
	 * @property {string | null} [selectedId]
	 * @property {string} [heightClass]
	 * @property {HTMLInputElement | null} [inputElement]
	 * @property {(option: SearchResult | ExternalOption) => void} onpick
	 */

	/** @type {Props} */
	let {
		query = $bindable(''),
		selectedId = null,
		heightClass,
		inputElement = $bindable(null),
		onpick,
	} = $props();

	const TYPE_FILTERS = [
		{ value: 'all', label: 'All', types: ['article', 'content'] },
		{ value: 'article', label: 'Articles', types: ['article'] },
		{ value: 'content', label: 'Content', types: ['content'] },
	];

	/** @type {Record<string, import('svelte').Component<{ result: any }>>} */
	const RESULT_VIEWS = {
		article: ArticleResult,
		description: ArticleResult,
		content: ContentResult,
		external: ExternalResult,
	};

	let typeFilter = $state('all');

	const externalUrl = $derived(getExternalUrl(query.trim()));

	const search = createPagedSearch(() =>
		externalUrl
			? null
			: {
					query: query.trim(),
					types: TYPE_FILTERS.find(({ value }) => value === typeFilter)?.types ?? [],
				}
	);

	/** @type {Array<SearchResult | ExternalOption>} */
	const options = $derived(
		externalUrl ? [{ type: 'external', id: 'external', url: externalUrl }] : search.results
	);
</script>

<SearchPicker
	{search}
	{options}
	{heightClass}
	{onpick}
	bind:query
	bind:inputElement
	icon={Link2Icon}
	label="Search the wiki or paste a URL"
	placeholder="Search articles and content, or paste a URL"
	listLabel="Newest articles and content"
	isSelected={(/** @type {SearchResult | ExternalOption} */ option) => option.id === selectedId}
>
	{#snippet filters()}
		<div class="flex" role="group" aria-label="Show">
			{#each TYPE_FILTERS as filter, index (filter.value)}
				<Button
					aria-pressed={typeFilter === filter.value}
					on:click={() => (typeFilter = filter.value)}
					class="{index ? 'rounded-l-none!' : ''} {index < TYPE_FILTERS.length - 1
						? 'rounded-r-none!'
						: ''} {typeFilter === filter.value ? '' : 'opacity-50'}"
				>
					{filter.label}
				</Button>
			{/each}
		</div>
	{/snippet}

	{#snippet option(/** @type {SearchResult | ExternalOption} */ item)}
		{@const View = RESULT_VIEWS[item.type ?? 'article']}
		<View result={item} />
	{/snippet}
</SearchPicker>
