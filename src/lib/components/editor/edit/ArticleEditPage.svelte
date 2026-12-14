<script>
	import { untrack } from 'svelte';
	import { page } from '$app/stores';
	import { resolve } from '$app/paths';

	import { sanitizeTitle } from '$lib/components/editor/utils/sanitizeTitle';
	import { WIKI_PATH, Y_POST_TYPES } from '$lib/constants/constants';
	import { POST_TYPE_VIEWS } from '$lib/postTypes';
	import PostEditPage from './PostEditPage.svelte';

	/**
	 * @typedef {Object} Props
	 * @property {import('../../../../routes/w/[title]/edit/$types').PageData} data
	 */

	/** @type {Props} */
	let { data } = $props();

	const { post, update, initialUpdate, isModerator } = $derived(data);
	const { title, rawTitle } = $derived(post);

	const view = POST_TYPE_VIEWS[Y_POST_TYPES.ARTICLE];
	const viewPath = $derived(resolve('/w/[title]', { title }));

	let newTitle = $state(untrack(() => data.post.rawTitle));

	let titleError = $derived.by(() => {
		if (newTitle.length === 0) {
			return new Error('No title set!');
		}

		const { sanitized } = sanitizeTitle(newTitle);
		if (sanitized.length === 0) {
			return new Error('Illegal title.');
		}

		return null;
	});

	// A moderator may have renamed it.
	/** @param {string} savedTitle */
	const getSavedPath = (savedTitle) => resolve('/w/[title]', { title: savedTitle });
</script>

<svelte:head>
	<title>Editing &quot;{rawTitle}&quot; - Community Forsen Wiki</title>
	<meta name="og:title" content="Editing &quot;{rawTitle}&quot; - Community Forsen Wiki" />

	<meta name="description" content="Edit the &quot;{rawTitle}&quot; article on forsen.wiki" />
	<meta
		property="og:description"
		content="Edit the &quot;{rawTitle}&quot; article on forsen.wiki"
	/>

	<link rel="canonical" href="{$page.url.origin}{viewPath}" />
	<meta property="og:url" content="{$page.url.origin}{viewPath}" />
</svelte:head>

<PostEditPage
	{post}
	{update}
	{initialUpdate}
	isModerator={!!isModerator}
	{view}
	{viewPath}
	{getSavedPath}
	{newTitle}
>
	{#snippet intro()}
		Editing the <strong>"{rawTitle}"</strong> article.
	{/snippet}

	{#snippet moderationFields(/** @type {() => void} */ unsetError)}
		<div class="mb-4">
			<label>
				<strong>Title <small>(Must be unique, keep it short.)</small></strong>
				<input
					oninput={unsetError}
					required
					class="w-full rounded-sm p-2 {titleError ? 'bg-red-200!' : ''} input-color"
					bind:value={newTitle}
				/>
				{#if titleError}
					<strong class="text-red-600 dark:text-red-500">{titleError.message}</strong>
				{:else}
					<small
						><span class="font-bold">URL:</span>
						<span>{WIKI_PATH}{sanitizeTitle(newTitle).sanitized}</span></small
					>
				{/if}
			</label>
		</div>
	{/snippet}
</PostEditPage>
