<script>
	/* eslint-disable svelte/no-at-html-tags */
	import Box from '#lib/components/Box.svelte';
	import Container from '#lib/components/Container.svelte';
	import ToC from '#lib/components/ToC/index.svelte';
	import changelogsHTML from './changelogs.html?raw';
	import { SITE_NAME, STREAMER_NAME, WIKI_NAME } from '#lib/environment/wiki.js';
</script>

<svelte:head>
	<title>{SITE_NAME}</title>
	<meta name="description" content="{WIKI_NAME} changelogs" />
</svelte:head>

<Container>
	<article class="relative flex grow flex-col gap-4">
		<div class="flex grow flex-col gap-4 lg:flex-row">
			<Box class="flex grow flex-col p-4 lg:mb-0">
				<main class="article-root prose dark:prose-invert max-w-[unset] grow">
					<h1>Changelogs</h1>

					<p>Compared to {STREAMER_NAME}, this project actually attempts to improve itself.</p>

					{@html changelogsHTML}
				</main>
			</Box>

			<ToC />
		</div>
	</article>
</Container>
