<script>
	import { Link2Icon } from '@lucide/svelte';
	import ToggleButtons from '$lib/components/ToggleButtons.svelte';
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

	/** @type {Record<string, import('svelte').Component<{ result: any, linkTabIndex?: number }>>} */
	const RESULT_VIEWS = {
		article: ArticleResult,
		description: ArticleResult,
		content: ContentResult,
		external: ExternalResult,
	};

	let typeFilter = $state('all');
	/** @type {import('$lib/constants/search').SearchOrder} */
	let orderBy = $state('relevance');

	const externalUrl = $derived(getExternalUrl(query.trim()));

	const search = createPagedSearch(() =>
		externalUrl
			? null
			: {
					query: query.trim(),
					types: TYPE_FILTERS.find(({ value }) => value === typeFilter)?.types ?? [],
					orderBy,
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
	bind:orderBy
	bind:inputElement
	icon={Link2Icon}
	label="Search the wiki or paste a URL"
	placeholder="Search articles and content, or paste a URL"
	isSelected={(/** @type {SearchResult | ExternalOption} */ option) => option.id === selectedId}
>
	{#snippet filters()}
		<ToggleButtons
			options={TYPE_FILTERS}
			bind:value={typeFilter}
			label="Show"
			buttonClass="flex-1"
		/>
	{/snippet}

	{#snippet option(/** @type {SearchResult | ExternalOption} */ item, linkTabIndex)}
		{@const View = RESULT_VIEWS[item.type ?? 'article']}
		<View result={item} {linkTabIndex} />
	{/snippet}
</SearchPicker>
