<script>
	import { Y_POST_TYPES } from '#lib/constants/constants.js';
	import ArticleEditPage from '#lib/components/editor/edit/ArticleEditPage.svelte';
	import ContentDescriptionEditPage from '#lib/components/editor/edit/ContentDescriptionEditPage.svelte';

	/**
	 * @type {import('./$types').PageProps}
	 */
	let { data } = $props();

	/** @type {Partial<Record<import('#lib/postTypes.js').PostType, typeof ArticleEditPage>>} */
	const EDIT_PAGES = {
		[Y_POST_TYPES.ARTICLE]: ArticleEditPage,
		[Y_POST_TYPES.CONTENT]: ContentDescriptionEditPage,
	};

	const EditPage = $derived(EDIT_PAGES[data.type] ?? ArticleEditPage);
</script>

<EditPage {data} />
