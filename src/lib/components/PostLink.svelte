<script>
	import Link from '$lib/components/Link.svelte';
	import { getPostPath } from '$lib/utils/contentTitle';
	import { getPostView } from '$lib/postTypes';

	/** @type {{ post: { title: string, rawTitle: string }, [key: string]: any }} */
	let { post, ...rest } = $props();
</script>

<Link {...rest} href={getPostPath(post.title)}
	>{getPostView(post.title).getLabel(post.rawTitle)}</Link
>
