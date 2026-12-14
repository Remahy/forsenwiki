<script>
	import { page } from '$app/stores';
	import { resolve } from '$app/paths';

	import { Y_POST_TYPES } from '$lib/constants/constants';
	import { POST_TYPE_VIEWS } from '$lib/postTypes';
	import PostEditPage from './PostEditPage.svelte';

	/**
	 * @typedef {Object} Props
	 * @property {import('../../../../routes/w/[title]/edit/$types').PageData} data
	 */

	/** @type {Props} */
	let { data } = $props();

	const { post, update, initialUpdate, isModerator } = $derived(data);
	const { rawTitle } = $derived(post);

	const view = POST_TYPE_VIEWS[Y_POST_TYPES.CONTENT];
	// A description shares its content's id.
	const viewPath = $derived(resolve('/content/[id]', { id: post.id }));

	const getSavedPath = () => viewPath;
</script>

<svelte:head>
	<title>Editing the description of &quot;{rawTitle}&quot; - Community Forsen Wiki</title>
	<meta
		name="og:title"
		content="Editing the description of &quot;{rawTitle}&quot; - Community Forsen Wiki"
	/>

	<meta
		name="description"
		content="Edit the description of the &quot;{rawTitle}&quot; content on forsen.wiki"
	/>
	<meta
		property="og:description"
		content="Edit the description of the &quot;{rawTitle}&quot; content on forsen.wiki"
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
>
	{#snippet intro()}
		Editing the description of <strong>"{rawTitle}"</strong>.
	{/snippet}
</PostEditPage>
