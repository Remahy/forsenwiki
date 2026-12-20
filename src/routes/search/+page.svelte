<script>
	import Masonry from 'svelte-bricks';
	import { formatRelative } from 'date-fns';
	import { enGB } from 'date-fns/locale';
	import InfiniteLoading from 'svelte-infinite-loading';

	import { page } from '$app/stores';
	import { searchRequest } from '$lib/api/search';
	import Link from '$lib/components/Link.svelte';
	import LinkBox from '$lib/components/LinkBox.svelte';
	import Search from '$lib/components/Search/index.svelte';
	import { getImageCacheURL } from '$lib/utils/getImageCacheURL';
	import { getPostPath } from '$lib/utils/contentTitle';
	import Box from '$lib/components/Box.svelte';
	import ContentPreview from '$lib/components/content/ContentPreview.svelte';
	import Badge from '$lib/components/Badge.svelte';
	import {
		CONTENT_TYPE_BADGES,
		NSFW_BADGE,
		SEARCH_TYPE_BADGES,
	} from '$lib/components/Search/badges';
	import { parseSearchURL } from '$lib/components/Search/parseSearchURL';

	/** @type {import('../api/search/+server').QueryResult[]} */
	let results = $state($page.data.results);

	let currentQuery = $derived(parseSearchURL($page.url));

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
	<title>Search the Community Forsen Wiki</title>
	<meta
		name="description"
		content="Query for forsen, forsen forsen forsen forsen forsen forsen, and more."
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
					{@const badge = SEARCH_TYPE_BADGES[result.type ?? 'article']}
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
								<Badge class={badge.color}>{badge.label}</Badge>
								{#if result.fileType}
									{@const { icon, label } = CONTENT_TYPE_BADGES[result.fileType]}
									<Badge {icon}>{label}</Badge>
								{/if}
								{#if result.isNSFW}
									<Badge class={NSFW_BADGE.color}>{NSFW_BADGE.label}</Badge>
								{/if}

								<span title={result.rawTitle}>
									<strong>{result.rawTitle}</strong>
								</span>
							</div>

							<small title={new Date(result.createdTimestamp).toUTCString()}
								>{formatRelative(result.createdTimestamp, Date.now(), {
									locale: enGB,
								})}&nbsp;</small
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
					forsen.wiki v0.0.1 launched {formatRelative('2024-05-25T11:42:29.000Z', Date.now(), {
						locale: enGB,
					})}
					<span title={new Date('2024-05-25T11:42:29.000Z').toUTCString()}
						>({new Date('2024-05-25T11:42:29.000Z').toDateString()})</span
					>
				</div>
			</InfiniteLoading>
		{:else if $page.url.searchParams.get('query')}
			<p><strong>No search results found.</strong></p>
		{/if}
	</main>
</section>
