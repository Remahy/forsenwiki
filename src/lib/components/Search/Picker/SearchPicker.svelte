<script>
	import { tick } from 'svelte';
	import { SearchIcon } from '@lucide/svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import Select from '$lib/components/Select.svelte';
	import { DEFAULT_SEARCH_ORDER, SEARCH_ORDERS } from '$lib/constants/search';

	/**
	 * @typedef {Object} Props
	 * @property {ReturnType<typeof import('./pagedSearch.svelte').createPagedSearch>} search
	 * @property {any[]} [options]
	 * @property {string} query
	 * @property {import('$lib/constants/search').SearchOrder} [orderBy]
	 * @property {string} label
	 * @property {string} [placeholder]
	 * @property {string} itemsLabel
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
		options,
		query = $bindable(''),
		orderBy = $bindable(DEFAULT_SEARCH_ORDER),
		label,
		placeholder = '',
		itemsLabel,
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

	const optionList = $derived(options ?? search.results);
	const queryText = $derived(query.trim());

	let activeIndex = $state(-1);

	/** @type {HTMLElement | null} */
	let listElement = $state(null);

	const effectiveIndex = $derived(
		activeIndex >= 0 ? activeIndex : queryText && !search.isSearching && optionList.length ? 0 : -1
	);

	/** @param {number} index */
	const getOptionId = (index) => `${id}-option-${index}`;

	/** @param {number} index */
	const moveTo = async (index) => {
		activeIndex = Math.max(0, Math.min(index, optionList.length - 1));

		await tick();
		document.getElementById(getOptionId(activeIndex))?.scrollIntoView({ block: 'nearest' });
	};

	const getColumnCount = () => {
		const [first, ...rest] = listElement?.children ?? [];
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
	<div class="flex flex-wrap items-center gap-2">
		<label class="relative flex min-w-48 grow items-center">
			<span class="sr-only">{label}</span>
			{#if search.isSearching}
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
				aria-controls="{id}-list"
				aria-activedescendant={effectiveIndex >= 0 ? getOptionId(effectiveIndex) : undefined}
				class="input-color min-h-10.5 w-full rounded-sm py-2 pr-3 pl-10"
			/>
		</label>

		{@render filters?.()}
	</div>

	<div class="flex items-center justify-between gap-4 text-sm">
		<strong class="min-w-0 truncate">
			{#if queryText}
				Results for "{queryText}"
			{:else}
				{orderBy === 'asc' ? 'Oldest' : 'Newest'} {itemsLabel}
			{/if}
		</strong>
		<span aria-live="polite" class="sr-only whitespace-nowrap"
			>{optionList.length ? `${optionList.length} shown` : ''}</span
		>
		<label class="flex shrink-0 items-center">
			<span class="sr-only">Sort</span>
			<Select title="Sort" bind:value={orderBy}>
				{#each SEARCH_ORDERS as { value, label: orderLabel } (value)}
					<option {value}>{orderLabel}</option>
				{/each}
			</Select>
		</label>
	</div>

	{#if search.error}
		<span class="font-bold text-red-700">{search.error}</span>
	{/if}

	<div class="forsen-wiki-theme-border overflow-y-auto rounded-sm border p-1 {heightClass}">
		<div bind:this={listElement} id="{id}-list" role="listbox" aria-label={label} class={listClass}>
			{#each optionList as item, index (`${item.type ?? 'article'}:${item.id}`)}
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

		{#if !optionList.length && !search.isSearching}
			<p class="m-6 text-center">{emptyText}</p>
		{/if}

		{#if search.hasMore}
			<div class="flex justify-center p-3">
				<button
					type="button"
					class="forsen-wiki-theme-border flex min-h-10 items-center gap-2 rounded-sm border px-4 hover:bg-violet-500/10 disabled:opacity-50"
					disabled={search.isLoadingMore}
					onclick={search.loadMore}
				>
					{#if search.isLoadingMore}<Spinner size="16" />{/if}
					Load more
				</button>
			</div>
		{/if}
	</div>
</div>
