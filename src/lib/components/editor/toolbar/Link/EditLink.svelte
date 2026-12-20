<script>
	import { untrack } from 'svelte';
	import { getEditor } from '$lib/components/editor/context';
	import LinkSearch from '$lib/components/Search/Picker/LinkSearch.svelte';
	import SectionSelect from './SectionSelect.svelte';
	import {
		getExternalTarget,
		getLinkQuery,
		getLinkTarget,
		getResultTarget,
		getSection,
		getTargetUrl,
	} from './linkTarget';

	/**
	 * @typedef {import('./linkTarget').LinkTarget} LinkTarget
	 */

	/**
	 * @typedef {Object} Props
	 * @property {import('$lib/lexical/custom').ALinkNode} selectedNode
	 */

	/** @type {Props} */
	let { selectedNode } = $props();

	let editor = $derived(getEditor());

	const link = untrack(() => ({
		url: selectedNode.__url,
		isInternal: selectedNode.__isInternal,
		internalId: selectedNode.__internalId,
	}));

	let query = $state(getLinkQuery(link));
	/** @type {LinkTarget | null} */
	let target = $state(getLinkTarget(link));
	let section = $state(getSection(link.url));

	/** @param {LinkTarget} newTarget */
	const update = (newTarget) => {
		target = newTarget;

		editor.update(() => {
			selectedNode.setIsInternal(newTarget.isInternal);

			if (newTarget.isInternal) {
				selectedNode.setInternalId(newTarget.internalId ?? undefined);
			}

			selectedNode.setURL(getTargetUrl(newTarget, section));
		});
	};

	/** @param {import('$lib/api/search').SearchResult | { type: 'external', url: string }} option */
	const onpick = (option) => {
		section = '';

		if (option.type === 'external') {
			update(getExternalTarget(/** @type {{ url: string }} */ (option).url));
			return;
		}

		update(getResultTarget(/** @type {import('$lib/api/search').SearchResult} */ (option)));
	};

	/** @param {string} value */
	const onSectionChange = (value) => {
		section = value;

		if (target) {
			update(target);
		}
	};
</script>

<div class="flex flex-col gap-4">
	<LinkSearch bind:query selectedId={target?.internalId ?? null} heightClass="h-72" {onpick} />

	{#if target}
		<div class="flex min-w-0 flex-col gap-1">
			<strong>Links to</strong>
			<span class="truncate" title={getTargetUrl(target, section)}
				>{getTargetUrl(target, section)}</span
			>
		</div>

		{#if target.title}
			<SectionSelect title={target.title} value={section} onchange={onSectionChange} />
		{/if}
	{/if}
</div>
