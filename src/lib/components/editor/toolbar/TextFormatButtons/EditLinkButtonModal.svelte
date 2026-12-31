<script>
	import { onMount, tick, untrack } from 'svelte';
	import { Trash2Icon, XIcon } from '@lucide/svelte';

	import { modal } from '#lib/stores/modal.js';
	import Button from '#lib/components/Button.svelte';
	import LinkSearch from '#lib/components/Search/Picker/LinkSearch.svelte';
	import { getExternalUrl } from '#lib/components/Search/Picker/externalUrl.js';
	import LinkTargetFields from '../Link/LinkTargetFields.svelte';
	import { createLinkQuery } from '../Link/linkQuery.svelte.js';
	import {
		getExternalTarget,
		getLinkTarget,
		getResultTarget,
		getSection,
		getTargetUrl,
	} from '../Link/linkTarget';

	/**
	 * @typedef {import('@lexical/link').LinkAttributes} LinkAttributes
	 * @typedef {import('../Link/linkTarget').LinkTarget} LinkTarget
	 */

	/**
	 * @typedef {Object} Props
	 * @property {boolean} [hasLink]
	 * @property {(obj: { url: string, isInternal: boolean, internalId: string | null, rawTitle: string | null }, attrs: LinkAttributes) => void} [onSubmit]
	 * @property {() => void} [deleteLink]
	 * @property {string} [url]
	 * @property {LinkAttributes} [attrs]
	 * @property {boolean} [isInternal]
	 * @property {string | null} [internalId]
	 */

	/** @type {Props} */
	let {
		hasLink = false,
		onSubmit = () => {},
		deleteLink = () => {},
		url = '',
		attrs = {},
		isInternal = false,
		internalId = null,
	} = $props();

	const link = untrack(() => ({ url, isInternal, internalId }));

	// Replacing the value drops the selection that lets the user type over it.
	const query = createLinkQuery(link, async () => {
		await tick();
		if (inputElement && document.activeElement === inputElement) {
			inputElement.select();
		}
	});
	/** @type {LinkTarget | null} */
	let resultTarget = $state(link.isInternal ? getLinkTarget(link) : null);
	let section = $state(getSection(link.url));

	/** @type {HTMLInputElement | null} */
	let inputElement = $state(null);

	const externalUrl = $derived(getExternalUrl(query.value.trim()));
	const target = $derived(externalUrl ? getExternalTarget(externalUrl) : resultTarget);

	const cancel = () => {
		$modal.isOpen = false;
	};

	const handleDeleteLink = () => {
		deleteLink();
		$modal.isOpen = false;
	};

	const handleSubmit = () => {
		if (!target) {
			return;
		}

		const { isInternal, internalId, rawTitle } = target;
		onSubmit({ url: getTargetUrl(target, section), isInternal, internalId, rawTitle }, attrs);
		$modal.isOpen = false;
	};

	/** @param {import('#lib/api/search/index.js').SearchResult | { type: 'external' }} option */
	const onpick = (option) => {
		if (option.type === 'external') {
			handleSubmit();
			return;
		}

		resultTarget = getResultTarget(
			/** @type {import('#lib/api/search/index.js').SearchResult} */ (option)
		);
		section = '';
	};

	onMount(() => {
		inputElement?.focus();
		inputElement?.select();
	});
</script>

<div class="modal-color pointer-events-auto relative p-0">
	<header class="forsen-wiki-theme-border flex items-center justify-between border-b p-6">
		<h1 class="text-xl font-semibold lg:text-2xl">Edit link</h1>
		<Button class="ml-auto inline-flex items-center rounded-lg" on:click={cancel}>
			<XIcon />
		</Button>
	</header>

	<main class="forsen-wiki-theme-border flex flex-col gap-4 border-b p-6">
		<LinkSearch
			bind:query={query.value}
			bind:inputElement
			selectedId={target?.internalId ?? null}
			{onpick}
		/>

		{#if target}
			<LinkTargetFields {target} {section} onsectionchange={(value) => (section = value)} />
		{/if}
	</main>

	<footer class="flex items-center gap-2 p-6">
		{#if hasLink}
			<Button class="bg-red-600 font-bold hover:bg-red-700" on:click={handleDeleteLink}>
				<Trash2Icon /> Remove link
			</Button>
		{/if}

		<Button class="ml-auto" on:click={cancel}>Cancel</Button>
		<Button disabled={!target} on:click={handleSubmit}>Save link</Button>
	</footer>
</div>
