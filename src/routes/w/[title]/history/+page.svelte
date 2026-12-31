<script>
	import { SquarePenIcon, FileIcon, CircleAlertIcon } from '@lucide/svelte';
	import { page } from '$app/state';

	import Box from '#lib/components/Box.svelte';
	import Container from '#lib/components/Container.svelte';
	import Link from '#lib/components/Link.svelte';
	import LinkButton from '#lib/components/LinkButton.svelte';
	import SuggestionBox from '#lib/components/SuggestionBox.svelte';
	import StreamerModeShow from '#lib/components/StreamerModeShow.svelte';
	import { canDiff, NOT_COMPARABLE_MESSAGE } from '#lib/y/rows.js';
	import { getPostPath } from '#lib/utils/contentTitle.js';
	import { getPostView } from '#lib/postTypes.js';
	import { HOST, SITE_NAME } from '#lib/environment/wiki.js';

	let { data } = $props();

	const { title, rawTitle, postUpdates, totalByteLength } = $derived(data);

	const view = $derived(getPostView(title));

	let to = $state(1);
	let from = $state(0);

	let link = $derived(
		canDiff(postUpdates[to], postUpdates[from])
			? `history/${postUpdates[to].id}-${postUpdates[from].id}`
			: null
	);
</script>

<svelte:head>
	<title>&quot;{rawTitle}&quot; history - {SITE_NAME}</title>
	<meta name="og:title" content="&quot;{rawTitle}&quot; history - {SITE_NAME}" />

	<meta name="description" content="History for &quot;{rawTitle}&quot; on {HOST}" />
	<meta property="og:description" content="History for &quot;{rawTitle}&quot; on {HOST}" />

	<link rel="canonical" href="{page.url.origin}{getPostPath(title)}" />
	<meta property="og:url" content="{page.url.origin}{getPostPath(title)}" />
</svelte:head>

<Container>
	<SuggestionBox>
		<div class="flex w-full gap-2">
			<div class="flex grow items-center overflow-hidden">
				<p>
					<strong>History for &quot;{view.getLabel(rawTitle)}&quot;</strong>
				</p>
			</div>

			<div class="flex shrink-0 items-start gap-2">
				<LinkButton href={getPostPath(title)} class="flex items-center gap-2 text-sm">
					<FileIcon size="16" /><span class="hidden md:inline">View {view.pageName}</span>
				</LinkButton>

				<LinkButton href="/w/{title}/edit" reload class="flex items-center gap-2 text-sm">
					<SquarePenIcon size="16" /><span class="hidden md:inline">Edit {view.name}</span>
				</LinkButton>
			</div>
		</div>

		<p><span class="font-bold">Current total length:</span> {totalByteLength} bytes.</p>
	</SuggestionBox>

	<Box class="p-4">
		{#if link}
			<div class="flex">
				<LinkButton href={link} class="flex items-center gap-2 text-sm">
					Compare selected versions</LinkButton
				>
			</div>
		{/if}

		<div class="prose dark:prose-invert mt-3 max-w-[unset]">
			<ul>
				{#each postUpdates as postUpdate, index (postUpdate.id)}
					<li
						class:mt-3={index !== 0}
						class:outline-dashed={index === to || index === from}
						class:outline-1={index === to || index === from}
						class="{index === to || index === from ? 'dark:outline-white/25' : ''} p-2 {index % 2
							? 'bg-black/10 dark:bg-white/5'
							: ''}"
					>
						<div class="flex items-center">
							{#if !canDiff(postUpdate)}
								<span title={NOT_COMPARABLE_MESSAGE}>
									<CircleAlertIcon size={16} />
									<span class="hidden">{NOT_COMPARABLE_MESSAGE}</span>
								</span>
								<input type="radio" disabled class="invisible" />
							{:else}
								{#if from < index}
									<input type="radio" value={index} bind:group={to} />
								{:else}
									<input type="radio" disabled class="invisible" />
								{/if}

								{#if to > index}
									<input type="radio" value={index} bind:group={from} />
								{:else}
									<input type="radio" disabled class="invisible" />
								{/if}
							{/if}

							<span>
								<Link
									href="/w/{title}/history/{postUpdate.id}"
									class="ml-2"
									title={new Date(postUpdate.createdTimestamp).toUTCString()}
								>
									{new Date(postUpdate.createdTimestamp).toLocaleString()}
								</Link>

								<span class="text-xs"
									>by <StreamerModeShow>
										<Link
											href="/user/{postUpdate.metadata.user.id}"
											target="_blank"
											class="decoration-1!">{postUpdate.metadata.user.name}</Link
										>
									</StreamerModeShow>
								</span>

								{#if postUpdate.metadata.byteLength}
									<span class="text-xs opacity-50">({postUpdate.metadata.byteLength})</span>
								{/if}

								{#if postUpdate.metadata.newTitle}
									<span class="text-xs">
										(<span class="font-bold">Title change:</span>
										"{postUpdate.metadata.newTitle}"{#if postUpdate.metadata.oldTitle}
											&nbsp;<i>was "{postUpdate.metadata.oldTitle}"</i>
										{/if})
									</span>
								{/if}

								{#if index === 0}
									<span class="text-xs">(current)</span>
								{/if}
							</span>
						</div>
					</li>
				{/each}
			</ul>
		</div>
	</Box>
</Container>
