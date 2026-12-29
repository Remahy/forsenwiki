<script>
	import { FileIcon, GitCompareIcon, HistoryIcon } from '@lucide/svelte';
	import { page } from '$app/stores';

	import '$lib/components/editor/Article.css';

	import Container from '$lib/components/Container.svelte';
	import LinkButton from '$lib/components/LinkButton.svelte';
	import Box from '$lib/components/Box.svelte';
	import Article from '$lib/components/Article.svelte';
	import StreamerModeShow from '$lib/components/StreamerModeShow.svelte';
	import Link from '$lib/components/Link.svelte';
	import { HOST, SITE_NAME } from '$lib/environment/wiki';

	let { data } = $props();

	const {
		title,
		rawTitle,
		createdTimestamp,
		author,
		current,
		comparable,
		byteLength,
		toPostUpdateId,
		recentPostUpdateId,
		html,
	} = $derived(data);

	const date = $derived(new Date(createdTimestamp));

	const displayTitle = $derived(`"${date.toLocaleString()}" version for "${rawTitle}" article`);
</script>

<svelte:head>
	<title>{displayTitle} - {SITE_NAME}</title>
	<meta name="og:title" content="{displayTitle} - {SITE_NAME}" />

	<meta name="description" content="{displayTitle} on {HOST}" />
	<meta property="og:description" content="{displayTitle} on {HOST}" />

	<link rel="canonical" href="{$page.url.origin}/w/{title}" />
	<meta property="og:url" content="{$page.url.origin}/w/{title}" />
</svelte:head>

<Container>
	<article class="relative flex grow flex-col gap-8">
		<header class="bg-heading-message p-4">
			<div class="flex w-full gap-2">
				<div class="flex grow items-center overflow-hidden">
					<p>
						<strong title={date.toUTCString()}>{displayTitle}</strong>
					</p>
				</div>

				<div class="flex shrink-0 items-start gap-2">
					<LinkButton
						href="/w/{title}"
						class="flex items-center gap-2 text-sm"
						title="View live article"
					>
						<FileIcon size="16" />
						<span class="hidden lg:inline">View live article</span>
					</LinkButton>

					{#if !current && comparable}
						<LinkButton
							href="/w/{title}/history/{toPostUpdateId}-{recentPostUpdateId}"
							class="flex items-center gap-2 text-sm"
							title="Compare to live article"
						>
							<GitCompareIcon size="16" />
							<span class="hidden lg:inline">Compare to live article</span>
						</LinkButton>
					{/if}

					<LinkButton
						href="/w/{title}/history"
						class="flex items-center gap-2 text-sm"
						title="Return to history list"
					>
						<HistoryIcon size="16" />
						<span class="hidden lg:inline">Return to history list</span>
					</LinkButton>
				</div>
			</div>

			<div class="mt-4">
				{#if current}
					<p>This is the current live version of this article.</p>
				{:else}
					<p>This is a historical version of this article.</p>
				{/if}
				<p>
					<span class="font-bold">Version author:</span>
					<StreamerModeShow>
						<Link href="/user/{author?.id}" target="_blank" class="decoration-1!"
							>{author?.name}</Link
						>
					</StreamerModeShow>
				</p>
				<p><span>Update length:</span> {byteLength} bytes.</p>
			</div>
		</header>

		<div class="flex grow flex-col gap-4 xl:flex-row">
			<Box class="-mx-4 flex min-w-0 grow flex-col overflow-clip p-4 sm:mx-0 lg:mb-0">
				{#if html?.html}
					<main class="article-root prose dark:prose-invert max-w-[unset] grow">
						<div class="forsen-wiki-theme-border mb-2 border-b-2 pb-2">
							<strong class="text-4xl">{rawTitle}</strong>
						</div>

						<Article html={html.html} />
					</main>
				{:else}
					<i>Error: No HTML returned.</i>
				{/if}
			</Box>

			<div class="hidden xl:block xl:w-96 xl:min-w-96"></div>
		</div>
	</article>
</Container>
