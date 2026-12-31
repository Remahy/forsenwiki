<script>
	import { resolve } from '$app/paths';

	import { Y_POST_TYPES } from '#lib/constants/constants.js';
	import { POST_TYPE_VIEWS } from '#lib/postTypes.js';
	import PostEditPage from './PostEditPage.svelte';
	import { HOST } from '#lib/environment/wiki.js';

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

<PostEditPage
	{post}
	{update}
	{initialUpdate}
	isModerator={!!isModerator}
	{view}
	{viewPath}
	{getSavedPath}
	headTitle={`Editing the description of "${rawTitle}"`}
	headDescription={`Edit the description of the "${rawTitle}" content on ${HOST}`}
>
	{#snippet intro()}
		Editing the description of <strong>"{rawTitle}"</strong>.
	{/snippet}
</PostEditPage>
