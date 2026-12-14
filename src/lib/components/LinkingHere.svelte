<script>
	import PostLink from '$lib/components/PostLink.svelte';

	/** @type {{ posts: Array<{ title: string, rawTitle: string }> }} */
	let { posts } = $props();
</script>

{#if posts.length}
	<div class="article-footer-color p-4">
		<p>
			<span><strong>Linking here:</strong></span>
			<span>
				{#each posts as post, index (post.title)}
					<PostLink {post} reload />{index < posts.length - 1 ? ', ' : ''}
				{/each}
			</span>
		</p>
	</div>
{/if}
