<script>
	import Masonry from 'svelte-bricks';
	import InfiniteLoading from 'svelte-infinite-loading';

	import { page } from '$app/state';
	import { searchRequest } from '#lib/api/search/index.js';
	import Link from '#lib/components/Link.svelte';
	import LinkBox from '#lib/components/LinkBox.svelte';
	import Search from '#lib/components/Search/index.svelte';
	import { getImageCacheURL } from '#lib/utils/getImageCacheURL.js';
	import { getPostPath } from '#lib/utils/contentTitle.js';
	import Box from '#lib/components/Box.svelte';
	import ContentPreview from '#lib/components/content/ContentPreview.svelte';
	import ResultBadges from '#lib/components/Search/ResultBadges.svelte';
	import { getRelativeDate } from '#lib/utils/relativeDate.js';
	import { parseSearchURL } from '#lib/components/Search/parseSearchURL.js';
	import { HOST, LAUNCH_DATE, SITE_NAME, STREAMER_NAME } from '#lib/environment/wiki.js';

	/** @type {import('../api/search/+server').QueryResult[]} */
	let results = $state(page.data.results);

	let currentQuery = $derived(parseSearchURL(page.url));

	// @ts-ignore - These detail props are callbacks.
	function infiniteHandler({ detail: { complete, error, loaded } }) {
		const { query, types, options } = currentQuery;

		// Classic, good old, then & catch.
		searchRequest(query, types, { ...options, after: results.at(-1) })
			.then(async (res) => {
				if (!res.ok) {
					throw new Error(`Search failed with ${res.status}`);
				}

				const newData = await res.json();
				if (newData.length) {
					const scrollTop = window.scrollY;
					results = [...results, ...newData];
					setTimeout(() => {
						window.scrollTo({ top: scrollTop, behavior: 'instant' });
						loaded();
					}, 1000);
				} else {
					complete();
				}
			})
			.catch((err) => {
				console.error(err);
				error();
			});
	}
</script>

<svelte:head>
	<title>Search the {SITE_NAME}</title>
	<meta
		name="description"
		content="Query for {STREAMER_NAME}, {Array(6).fill(STREAMER_NAME).join(' ')}, and more."
	/>
</svelte:head>

<section class="container mx-auto flex grow flex-col gap-4 p-4 lg:py-12">
	<Box class="flex flex-col overflow-hidden p-4 lg:mb-0">
		<div class="box-heading-wrapper mb-2">
			<h2 class="text-2xl">Search</h2>
		</div>
		<div class="flex flex-col gap-2">
			<p class="m-0 text-xs">
				<span class="font-bold">Tip:</span>
				<span
					>Searching using an author's username shows everything they've created and modified.</span
				>
			</p>
			<Search />
		</div>
	</Box>

	<main class="flex flex-col gap-2">
		{#if results?.length}
			<Masonry
				items={results}
				getId={(result) => `${result.type ?? 'article'}:${result.id}`}
				animate={false}
				order="row-first"
			>
				{#snippet children({ item: result })}
					<LinkBox
						href={result.type === 'content' ? `/content/${result.id}` : getPostPath(result.title)}
						class="flex"
						style="content-visibility: auto;"
						id={result.id}
						target="_blank"
						label={result.rawTitle}
					>
						<div class="flex grow flex-col gap-2">
							{#if result.usedIn}
								{@const more = result.usedIn.total - result.usedIn.articles.length}
								<small
									>Used in {#each result.usedIn.articles as article, index (article.title)}{index
											? ', '
											: ''}<Link href="/w/{article.title}" target="_blank" class="font-bold"
											>{article.rawTitle}</Link
										>{/each}{more ? ` and ${more} more` : ''}</small
								>
							{/if}

							<div>
								<ResultBadges {result} />

								<span title={result.rawTitle}>
									<strong>{result.rawTitle}</strong>
								</span>
							</div>

							<small title={new Date(result.createdTimestamp).toUTCString()}
								>{getRelativeDate(result.createdTimestamp)}&nbsp;</small
							>

							{#if result.html?.text}
								<p>{result.html.text}</p>
							{/if}

							{#if result.html?.image}
								<img
									src={getImageCacheURL(result.html.image, { quality: 'low' }).toString()}
									alt=""
									loading="lazy"
								/>
							{/if}

							{#if result.type === 'content' && !result.isNSFW}
								<ContentPreview {...result} />
							{/if}
						</div>
					</LinkBox>
				{/snippet}
			</Masonry>

			<InfiniteLoading on:infinite={infiniteHandler}>
				<div slot="noResults"></div>
				<div slot="noMore">
					<span>End of the road.</span>
					<br />
					{#if LAUNCH_DATE}
						{HOST} v0.0.1 launched {getRelativeDate(LAUNCH_DATE)}
						<span title={new Date(LAUNCH_DATE).toUTCString()}
							>({new Date(LAUNCH_DATE).toDateString()})</span
						>
					{/if}
				</div>
			</InfiniteLoading>
		{:else if page.url.searchParams.get('query')}
			<p><strong>No search results found.</strong></p>
		{/if}
	</main>
</section>
