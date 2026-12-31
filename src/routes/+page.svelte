<script>
	import { onMount } from 'svelte';
	import { Dice4Icon, HistoryIcon, FolderSearchIcon, SquarePenIcon } from '@lucide/svelte';
	import { writable } from 'svelte/store';
	import { source } from 'sveltekit-sse';

	import { page } from '$app/state';
	import Box from '#lib/components/Box.svelte';
	import Link from '#lib/components/Link.svelte';
	import LinkButton from '#lib/components/LinkButton.svelte';
	import SuggestionBox from '#lib/components/SuggestionBox.svelte';
	import Container from '#lib/components/Container.svelte';
	import StreamerModeShow from '#lib/components/StreamerModeShow.svelte';
	import PuzzleGlobe from '#lib/components/PuzzleGlobe.svelte';
	import { getImageCacheURL } from '#lib/utils/getImageCacheURL.js';
	import { HOST, SITE_NAME, STREAMER_NAME } from '#lib/environment/wiki.js';
	import { DOMAIN } from '#lib/environment/environment.js';

	let streamerMode = $state(page.data.session?.user?.userSettings?.streamerMode);

	/**
	 * @typedef {import('./+page.server').LatestArticle} LatestArticle
	 * @typedef {import('./+page.server').GoatCounterHit} GoatCounterHit
	 * @typedef {import('./+page.server').MostLinkedArticle} MostLinkedArticle
	 */

	const globeItems = (page.data.mostLinkedArticles ?? []).map(
		(/** @type {MostLinkedArticle} */ article) => ({
			href: `/w/${article.title}`,
			title: article.rawTitle,
			description: article.snippet ?? '',
			image:
				article.image && !streamerMode
					? getImageCacheURL(article.image, { height: 400 }).toString()
					: null,
		})
	);

	/** @type {Writable<LatestArticle[]>} */
	const latestPosts = writable(page.data.latestArticles);
	/** @type {Writable<GoatCounterHit[]>} */
	const popularArticles = writable(page.data.popularArticles);

	const ssePostCreate = source('/api/adonis/frontpage').select('post:create');
	const sseArticlesPopular = source('/api/adonis/frontpage').select('articles:popular');

	onMount(() => {
		ssePostCreate.subscribe((v) => {
			if (v) {
				const values = $latestPosts;

				/** @type {LatestArticle} */
				const input = JSON.parse(v);
				if (
					new Date(values[0].createdTimestamp).getTime() ===
					new Date(input.createdTimestamp).getTime()
				) {
					return;
				}

				const newLength = values.unshift(input);
				if (newLength > 5) {
					values.pop();
				}

				latestPosts.set(values);
			}
		});
		sseArticlesPopular.subscribe((v) => {
			if (v) {
				/** @type {GoatCounterHit[]} */
				const input = JSON.parse(v);

				popularArticles.set(input);
			}
		});
	});
</script>

<svelte:head>
	<title>{SITE_NAME}</title>
	<meta
		name="description"
		content="All things {STREAMER_NAME}, {STREAMER_NAME} community and more."
	/>
</svelte:head>

<Container>
	{#if streamerMode}
		<SuggestionBox>
			<p class="m-0 text-center leading-10">
				<strong>Streamer mode is enabled.</strong>
			</p>
		</SuggestionBox>
	{/if}

	<div class="mb-4 w-full lg:mb-12">
		<PuzzleGlobe items={globeItems} seed={page.data.globeSeed} />
	</div>

	<nav aria-label="Navigation">
		<Box class="grid grid-cols-2 gap-2 p-4 sm:grid-cols-4">
			<LinkButton href="/activity" class="flex gap-2 whitespace-nowrap">
				<HistoryIcon /> <span>Activity</span>
			</LinkButton>
			<LinkButton href="/create" class="flex gap-2 whitespace-nowrap" reload>
				<SquarePenIcon /> <span>New article</span>
			</LinkButton>
			<LinkButton href="/search?type=article" class="flex gap-2 whitespace-nowrap">
				<FolderSearchIcon /> <span>Content</span>
			</LinkButton>
			<LinkButton href="/random" class="flex gap-2 whitespace-nowrap">
				<Dice4Icon /> <span>Random</span>
			</LinkButton>
		</Box>
	</nav>

	<div class="block grow gap-4 lg:flex lg:items-start">
		<div class="mb-4 flex grow flex-col lg:mb-0">
			<Box class="p-4">
				<div class="box-heading-wrapper mb-2">
					<h2 class="text-2xl">Latest articles</h2>
				</div>
				{#each $latestPosts as post, index (post.title)}
					<div class="p-2 {index % 2 ? 'bg-black/10 dark:bg-white/5' : ''}">
						<Link href="/w/{post.title}" class="inline-block min-w-32">
							<strong>{post.rawTitle}</strong>
						</Link>
						<span
							title={new Date(post.createdTimestamp).toUTCString()}
							class="inline-block min-w-32"
						>
							{new Date(post.createdTimestamp).toDateString()}&nbsp;
						</span>
						<small class="inline-block">
							<span class="font-bold">By:</span>
							<StreamerModeShow>
								<Link href="/user/{post.authorId}" class="decoration-1!">{post.author}</Link>
							</StreamerModeShow>
						</small>
					</div>
				{/each}
				<div
					class="box-heading-wrapper mt-2 flex items-center justify-end border-t-2 border-b-0! pt-2 pb-0!"
				>
					<Link href="/w">ALL ARTICLES</Link>
				</div>
			</Box>
		</div>

		{#if $popularArticles.length}
			<div class="flex flex-col gap-4 lg:w-96 lg:min-w-96">
				<Box class="p-4">
					<div class="box-heading-wrapper mb-2">
						<h2 class="text-2xl">Popular articles</h2>
					</div>
					{#each $popularArticles as article, index (article.path)}
						<div
							class="flex items-baseline justify-between gap-2 p-2 {index % 2
								? 'bg-black/10 dark:bg-white/5'
								: ''}"
						>
							<Link href={article.path}><strong>{article.title}</strong></Link>
							<span class="shrink-0">{article.count} hits</span>
						</div>
					{/each}
					<div
						class="box-heading-wrapper mt-2 flex items-center justify-end border-t-2 border-b-0! pt-2 pb-0!"
					>
						<Link href={DOMAIN.replace('://', '://stats.')} target="_blank" class="uppercase"
							>stats.{HOST}</Link
						>
					</div>
				</Box>
			</div>
		{/if}
	</div>
</Container>
