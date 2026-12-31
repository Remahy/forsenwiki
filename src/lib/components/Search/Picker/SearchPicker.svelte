<script>
	import { tick } from 'svelte';
	import { SearchIcon } from '@lucide/svelte';
	import Spinner from '#lib/components/Spinner.svelte';
	import Select from '#lib/components/Select.svelte';
	import { DEFAULT_SEARCH_ORDER, SEARCH_ORDERS } from '#lib/constants/search.js';

	/**
	 * @typedef {ReturnType<typeof import('./pagedSearch.svelte').createPagedSearch>} Search
	 */

	/**
	 * @typedef {Object} Props
	 * @property {Search} search
	 * @property {ReturnType<typeof import('./pagedSearch.svelte').createKappaWikiSearch>} [kappaWiki]
	 * @property {any[]} [options]
	 * @property {string} query
	 * @property {import('#lib/constants/search.js').SearchOrder} [orderBy]
	 * @property {string} label
	 * @property {string} [placeholder]
	 * @property {string} [emptyText]
	 * @property {string} [listClass]
	 * @property {string} [heightClass]
	 * @property {HTMLInputElement | null} [inputElement]
	 * @property {import('svelte').Component<any>} [icon]
	 * @property {(option: any) => boolean} [isSelected]
	 * @property {(option: any) => void} onpick
	 * @property {import('svelte').Snippet<[any, number]>} option
	 * @property {import('svelte').Snippet} [filters]
	 */

	/** @type {Props} */
	let {
		search,
		kappaWiki,
		options,
		query = $bindable(''),
		orderBy = $bindable(DEFAULT_SEARCH_ORDER),
		label,
		placeholder = '',
		emptyText = 'Found nothing.',
		listClass = 'flex flex-col',
		heightClass = 'h-[45vh]',
		inputElement = $bindable(null),
		icon: Icon = SearchIcon,
		isSelected = () => false,
		onpick,
		option,
		filters,
	} = $props();

	const id = $props.id();

	const ownList = $derived(options ?? search.results);
	const optionList = $derived(
		kappaWiki?.isShown ? [...ownList, ...kappaWiki.search.results] : ownList
	);
	const queryText = $derived(query.trim());

	let activeIndex = $state(-1);

	const effectiveIndex = $derived(
		activeIndex >= 0 ? activeIndex : queryText && !search.isSearching && optionList.length ? 0 : -1
	);

	const getListId = (isOther = false) => `${id}-${isOther ? 'other-' : ''}list`;

	/** @param {number} index */
	const getOptionId = (index) => `${id}-option-${index}`;

	/** @param {number} index */
	const moveTo = async (index) => {
		activeIndex = Math.max(0, Math.min(index, optionList.length - 1));

		await tick();
		document.getElementById(getOptionId(activeIndex))?.scrollIntoView({ block: 'nearest' });
	};

	const getColumnCount = () => {
		const isInOtherList = effectiveIndex >= ownList.length;
		const [first, ...rest] = document.getElementById(getListId(isInOtherList))?.children ?? [];
		if (!(first instanceof HTMLElement)) {
			return 1;
		}

		const nextRow = rest.findIndex(
			(option) => option instanceof HTMLElement && option.offsetTop !== first.offsetTop
		);

		return nextRow === -1 ? rest.length + 1 : nextRow + 1;
	};

	/** @param {KeyboardEvent} event */
	const onkeydown = (event) => {
		if (!optionList.length) {
			return;
		}

		const columnCount = getColumnCount();

		switch (event.key) {
			case 'ArrowDown':
				event.preventDefault();
				moveTo(effectiveIndex < 0 ? 0 : effectiveIndex + columnCount);
				break;
			case 'ArrowUp':
				event.preventDefault();
				moveTo(effectiveIndex - columnCount);
				break;
			case 'ArrowLeft':
			case 'ArrowRight':
				// Until the user arrows into the grid, these keys move the caret in the query.
				if (columnCount > 1 && activeIndex >= 0) {
					event.preventDefault();
					moveTo(activeIndex + (event.key === 'ArrowLeft' ? -1 : 1));
				}
				break;
			case 'Enter':
				if (optionList[effectiveIndex]) {
					event.preventDefault();
					onpick(optionList[effectiveIndex]);
				}
				break;
		}
	};
</script>

<div class="flex flex-col gap-3">
	<div class="flex items-center gap-2">
		<label class="relative flex min-w-0 grow items-center">
			<span class="sr-only">{label}</span>
			{#if search.isSearching || kappaWiki?.search.isSearching}
				<Spinner size="18" class="absolute left-3" />
			{:else}
				<Icon size="18" class="absolute left-3" aria-hidden="true" />
			{/if}
			<input
				bind:this={inputElement}
				bind:value={query}
				{onkeydown}
				oninput={() => (activeIndex = -1)}
				{placeholder}
				type="text"
				role="combobox"
				autocomplete="off"
				aria-expanded={optionList.length > 0}
				aria-controls={kappaWiki?.isShown ? `${getListId()} ${getListId(true)}` : getListId()}
				aria-activedescendant={effectiveIndex >= 0 ? getOptionId(effectiveIndex) : undefined}
				class="input-color min-h-10.5 w-full rounded-sm py-2 pr-3 pl-10 placeholder:text-sm"
			/>
		</label>

		<label class="flex shrink-0 items-center">
			<span class="sr-only">Sort</span>
			<Select title="Sort" class="min-h-10.5" bind:value={orderBy}>
				{#each SEARCH_ORDERS as { value, label: orderLabel } (value)}
					<option {value}>{orderLabel}</option>
				{/each}
			</Select>
		</label>
	</div>

	{@render filters?.()}

	<span aria-live="polite" class="sr-only"
		>{optionList.length ? `${optionList.length} shown` : ''}</span
	>

	{#if kappaWiki?.isAvailable}
		<label class="flex items-baseline gap-2">
			<input type="checkbox" bind:checked={kappaWiki.isShown} />
			<span>Also show files from other wikis</span>
		</label>
	{/if}

	<div class="forsen-wiki-theme-border overflow-y-auto rounded-sm border p-1 {heightClass}">
		{@render list(search, ownList, 0, label, getListId())}

		{#if kappaWiki?.isShown}
			<strong class="mt-4 mb-1 block p-1">Other wikis</strong>
			{@render list(
				kappaWiki.search,
				kappaWiki.search.results,
				ownList.length,
				'Files from other wikis',
				getListId(true)
			)}
		{/if}
	</div>
</div>

{#snippet list(
	/** @type {Search} */ source,
	/** @type {any[]} */ items,
	/** @type {number} */ firstIndex,
	/** @type {string} */ listLabel,
	/** @type {string} */ listId
)}
	{#if source.error}
		<span class="font-bold text-red-700">{source.error}</span>
	{/if}

	<div id={listId} role="listbox" aria-label={listLabel} class={listClass}>
		{#each items as item, itemIndex (`${item.type ?? 'article'}:${item.id}`)}
			{@const index = firstIndex + itemIndex}
			{@const isItemSelected = isSelected(item)}
			<!-- Arrow keys and Enter are handled on the input. -->
			<!-- svelte-ignore a11y_click_events_have_key_events -->
			<div
				role="option"
				tabindex="-1"
				id={getOptionId(index)}
				aria-selected={isItemSelected}
				onclick={() => {
					activeIndex = index;
					onpick(item);
				}}
				class="min-w-0 cursor-pointer rounded-sm p-1 text-left outline-violet-600 hover:bg-violet-500/10 {index ===
				effectiveIndex
					? 'bg-violet-500/10'
					: ''} {isItemSelected ? 'outline-2' : ''}"
			>
				{@render option(item, index === Math.max(effectiveIndex, 0) ? 0 : -1)}
			</div>
		{/each}
	</div>

	{#if !items.length && !source.isSearching && !source.error}
		<p class="m-6 text-center">{emptyText}</p>
	{/if}

	{#if source.hasMore}
		<div class="flex justify-center p-3">
			<button
				type="button"
				class="forsen-wiki-theme-border flex min-h-10 items-center gap-2 rounded-sm border px-4 hover:bg-violet-500/10 disabled:opacity-50"
				disabled={source.isLoadingMore}
				onclick={source.loadMore}
			>
				{#if source.isLoadingMore}<Spinner size="16" />{/if}
				Load more
			</button>
		</div>
	{/if}
{/snippet}
