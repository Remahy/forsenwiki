<script>
	import { untrack } from 'svelte';
	import { formatRelative } from 'date-fns';
	import { enGB } from 'date-fns/locale';
	import { Trash2Icon, XIcon } from '@lucide/svelte';
	import isUrl from 'is-url';

	import { modal } from '$lib/stores/modal';
	import Button from '$lib/components/Button.svelte';
	import { searchRequest } from '$lib/api/search';
	import { sanitizeUrl } from '../../utils/sanitizeUrl';
	import Spinner from '$lib/components/Spinner.svelte';
	import Link from '$lib/components/Link.svelte';
	import Select from '$lib/components/Select.svelte';
	import { createDebouncedSearch } from '../../utils/debouncedSearch.svelte';
	import { readPost } from '$lib/api/posts';
	import { getHeadings } from '$lib/components/ToC/getHeadings';
	import { getContentTitle, getPostPath } from '$lib/utils/contentTitle';

	/**
	 * @typedef {import('@lexical/link').LinkAttributes} LinkAttributes
	 * @typedef {import('$lib/api/search').SearchResult} SearchResult
	 */

	/**
	 * @typedef {Object} Props
	 * @property {boolean} [hasLink]
	 * @property {(obj: { url: string, isInternal: boolean, internalId: string | null, rawTitle: string | null }, attrs: LinkAttributes) => void} [onSubmit]
	 * @property {() => void} [deleteLink]
	 * @property {string} [url]
	 * @property {LinkAttributes} [attrs]
	 * @property {boolean} [isInternal]
	 * @property {string | null} internalId
	 */

	/** @type {Props} */
	let {
		hasLink = false,
		onSubmit = () => {},
		deleteLink = () => {},
		url = $bindable(''),
		attrs = {},
		isInternal = $bindable(false),
		internalId = $bindable(null),
	} = $props();

	let finalUrl = $state();

	/** @type {HTMLInputElement | null} */
	let inputElement = $state(null);

	let currentLinkType = $derived(isInternal ? 'internal' : 'external');

	let isValidLink = $state(false);

	let error = $state('');

	let rawTitle = $state('');

	let searchQuery = $state('');

	/** @param {string} value */
	const linkType = (value) => {
		if (!['external', 'internal'].includes(value)) {
			return;
		}

		currentLinkType = value;
		error = '';

		inputElement?.dispatchEvent(new Event('input', { bubbles: true }));
	};

	const handleDeleteLink = () => {
		deleteLink();
		$modal.isOpen = false;
	};

	/** @param {string} value */
	const handleExternalLink = (value) => {
		const sUrl = sanitizeUrl(value);
		if (isUrl(sUrl)) {
			isValidLink = true;
			finalUrl = sUrl;
			url = sUrl;
			return;
		}

		error = 'Link is invalid.';
	};

	/** @param {string} _value */
	const handleSearchInternalLink = (_value) => {
		let value = _value;

		if (value === finalUrl && internalId) {
			value = internalId;
		}

		searchQuery = value;

		if (!searchQuery) {
			error = 'Insert search query.';
		}
	};

	let heading = $state();
	/**
	 * @type {Array<{ label: string, id: string }>}
	 */
	let headings = $state([]);
	let loadingHeadings = $state(false);

	/** @param {string} title */
	const loadHeadings = async (title) => {
		loadingHeadings = true;

		/** @type {Response?} */
		let res;

		try {
			res = await readPost({ postTitle: title });
		} catch (error) {
			console.error(error);
			headings = [];
			loadingHeadings = false;
			return;
		}

		if (!res || res.status !== 200) {
			headings = [];
			loadingHeadings = false;
		}

		try {
			const json = await res.json();

			const { html } = json;

			const article = new DOMParser().parseFromString(`<main>${html}</main>`, 'text/html');

			const foundHeadings = getHeadings(article.body);

			headings = foundHeadings.map(({ id, textContent }) => ({ id, label: textContent }));
			loadingHeadings = false;
		} catch (error) {
			console.error(error);
			loadingHeadings = false;
			headings = [];
		}
	};

	/**
	 * @param {HTMLSelectElement} target
	 */
	const handleHeadingChange = (target) => {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity
		const url = new URL(finalUrl, window.location.origin);
		url.hash = target.value;
		finalUrl = url.pathname + url.hash;

		isInternal = true;
		isValidLink = true;
	};

	/** @param {SearchResult} result */
	const getLinkedTitle = (result) =>
		result.type === 'content' ? getContentTitle(result.id) : result.title;

	/** @param {SearchResult} value */
	const handleInternalLink = (value) => {
		const title = getLinkedTitle(value);

		finalUrl = getPostPath(title);
		rawTitle = value.rawTitle;
		internalId = value.id;
		isInternal = true;
		isValidLink = true;

		heading = '';
		loadHeadings(title);
	};

	/** @param {Event} e */
	const handleInputChange = (e) => {
		isValidLink = false;
		error = '';

		/** @type {HTMLInputElement} */
		const target = /** @type {any} */ (e.target);
		if (target) {
			const value = target.value;

			if (currentLinkType === 'external') {
				handleExternalLink(value);
			}

			if (currentLinkType === 'internal') {
				handleSearchInternalLink(value);
			}
		}
	};

	const cancel = () => {
		$modal.isOpen = false;
	};

	const handleSubmit = () => {
		onSubmit({ url: finalUrl, isInternal, internalId, rawTitle }, attrs);
		$modal.isOpen = false;
	};

	const search = createDebouncedSearch(
		() => searchQuery,
		/** @returns {Promise<SearchResult[]>} */
		async (query, signal) => {
			const res = await searchRequest(query, ['article', 'content'], { signal });

			if (!res.ok) {
				throw new Error(`Search failed: ${res.status}`);
			}

			return res.json();
		},
		{ initialValue: [] }
	);

	$effect(() => {
		// Trigger handleInputChange if we're, for example, provided an URL through a selection + copy & paste action.
		untrack(() => {
			if (url) {
				finalUrl = url;
				handleInputChange(/** @type {any} */ ({ target: { value: url } }));
			}
		});
	});
</script>

<div class="modal-color pointer-events-auto relative p-0">
	<header class="forsen-wiki-theme-border flex items-center justify-between border-b p-6">
		<h1 class="text-xl font-semibold lg:text-2xl">Edit link</h1>
		<Button class="ml-auto inline-flex items-center rounded-lg" on:click={cancel}>
			<XIcon />
		</Button>
	</header>

	<main class="forsen-wiki-theme-border flex flex-col gap-16 border-b p-6">
		<label class="flex flex-col gap-2" for="select">
			<strong>Type of link</strong>
			<div class="flex">
				<Button
					class="grow rounded-r-none! {currentLinkType === 'internal' ? '' : 'opacity-50'}"
					on:click={() => linkType('internal')}>Internal</Button
				>
				<Button
					class="grow rounded-l-none! {currentLinkType === 'external' ? '' : 'opacity-50'}"
					on:click={() => linkType('external')}>External</Button
				>
			</div>
		</label>

		{#if currentLinkType === 'internal' && finalUrl}
			<div>
				<div class="flex flex-col gap-2">
					<strong>URL</strong>
					<input
						class="input-color mb-2 w-full rounded-sm p-2 opacity-50"
						value={finalUrl}
						disabled
					/>
				</div>

				<div class="flex flex-col gap-2">
					<strong>Heading</strong>
					{#if !loadingHeadings}
						<Select
							title="Heading"
							class="input-color w-full rounded-sm p-2"
							onchange={(/** @type {{ currentTarget: HTMLSelectElement }} */ evt) =>
								handleHeadingChange(evt.currentTarget)}
							value={heading}
						>
							<option value=""></option>
							{#each headings as heading (heading.id)}
								<option value={heading.id}>{heading.label}</option>
							{/each}
						</Select>
					{:else}
						<div><Spinner /></div>
					{/if}
				</div>
			</div>
		{/if}

		<div class="flex flex-col gap-2">
			<label class="flex flex-col gap-2">
				<strong>{currentLinkType === 'internal' ? 'Search articles and content' : 'URL'}</strong>
				<input
					class="input-color w-full rounded-sm p-2"
					bind:value={url}
					oninput={handleInputChange}
					bind:this={inputElement}
					onclick={() => inputElement?.dispatchEvent(new Event('input', { bubbles: true }))}
				/>
			</label>

			{#if error || search.error}
				<span class="font-bold text-red-700">{error || search.error}</span>
			{/if}

			{#if currentLinkType === 'internal'}
				<div>
					{#if search.isSearching}
						<div class="flex grow items-center gap-2">
							<Spinner size="16" />
							<span>Searching for "{searchQuery}"...</span>
						</div>
					{:else}
						<strong>Results for "{searchQuery}"</strong>
					{/if}

					<div class="prose dark:prose-invert relative mt-2 flex max-w-[unset]">
						<table class="w-full table-auto">
							{#if search.results?.length}
								<thead>
									<tr>
										<th>Title</th>
										<th>Creation date</th>
										<th></th>
									</tr>
								</thead>
							{/if}
							<tbody>
								{#each search.results as result (result.id)}
									<tr class={internalId === result.id ? `bg-black/10 dark:bg-white/10` : ''}>
										<td>
											<Link href={getPostPath(getLinkedTitle(result))} target="_blank">
												{#if result.type === 'content'}<small>Content:</small>{/if}
												<strong>{result.rawTitle}</strong>
											</Link>
										</td>
										<td>{formatRelative(result.createdTimestamp, Date.now(), { locale: enGB })}</td>
										<td>
											<Button
												class="min-h-0! p-2! text-xs"
												on:click={() => handleInternalLink(result)}
											>
												<span>Select</span>
											</Button>
											<span>{internalId === result.id ? '(Selected)' : ''}</span>
										</td>
									</tr>
								{:else}
									<tr>
										<th><p>Found nothing.</p></th>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				</div>
			{/if}
		</div>
	</main>

	<footer class="flex items-center justify-end gap-2 p-6">
		{#if hasLink}
			<Button class="bg-red-600 font-bold hover:bg-red-700" on:click={handleDeleteLink}>
				<Trash2Icon /> Delete
			</Button>
		{/if}

		<Button disabled={!isValidLink} on:click={handleSubmit}>Submit</Button>
	</footer>
</div>
