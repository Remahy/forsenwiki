<script>
	import { onMount, untrack } from 'svelte';
	import { Trash2Icon, XIcon } from '@lucide/svelte';

	import { modal } from '$lib/stores/modal';
	import Button from '$lib/components/Button.svelte';
	import LinkSearch from '$lib/components/Search/Picker/LinkSearch.svelte';
	import { getExternalUrl } from '$lib/components/Search/Picker/externalUrl';
	import SectionSelect from '../Link/SectionSelect.svelte';
	import {
		getExternalTarget,
		getLinkQuery,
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

	let query = $state(getLinkQuery(link));
	/** @type {LinkTarget | null} */
	let resultTarget = $state(link.isInternal ? getLinkTarget(link) : null);
	let section = $state(getSection(link.url));

	/** @type {HTMLInputElement | null} */
	let inputElement = $state(null);

	const externalUrl = $derived(getExternalUrl(query.trim()));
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

	/** @param {import('$lib/api/search').SearchResult | { type: 'external' }} option */
	const onpick = (option) => {
		if (option.type === 'external') {
			handleSubmit();
			return;
		}

		resultTarget = getResultTarget(/** @type {import('$lib/api/search').SearchResult} */ (option));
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
		<LinkSearch bind:query bind:inputElement selectedId={target?.internalId ?? null} {onpick} />

		{#if target}
			<div class="flex flex-wrap items-end gap-4">
				<div class="flex min-w-0 grow basis-60 flex-col gap-2">
					<strong>Links to</strong>
					<span
						class="forsen-wiki-theme-border truncate rounded-sm border p-2"
						title={getTargetUrl(target, section)}>{getTargetUrl(target, section)}</span
					>
				</div>

				{#if target.title}
					<div class="grow basis-60">
						<SectionSelect
							title={target.title}
							value={section}
							onchange={(value) => (section = value)}
						/>
					</div>
				{/if}
			</div>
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
