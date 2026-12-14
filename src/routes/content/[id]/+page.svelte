<script>
	import { HistoryIcon, SquarePenIcon, Trash2Icon } from '@lucide/svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { browser } from '$app/environment';
	import { page } from '$app/state';

	import { changeName, deleteContent } from '$lib/api/content';
	import Box from '$lib/components/Box.svelte';
	import Container from '$lib/components/Container.svelte';
	import Button from '$lib/components/Button.svelte';
	import RandomButton from '$lib/components/RandomButton.svelte';
	import ImagePreview from '$lib/components/content/ImagePreview.svelte';
	import VideoPreview from '$lib/components/content/VideoPreview.svelte';
	import AudioPreview from '$lib/components/content/AudioPreview.svelte';
	import { STATIC_DOMAIN } from '$lib/environment/environment';
	import DocumentPreview from '$lib/components/content/DocumentPreview.svelte';
	import LinkPreview from '$lib/components/content/LinkPreview.svelte';
	import { LINK_CONTENT_TYPE } from '$lib/constants/content';
	import Link from '$lib/components/Link.svelte';
	import LinkButton from '$lib/components/LinkButton.svelte';
	import Article from '$lib/components/Article.svelte';
	import { getPostPath } from '$lib/utils/contentTitle';
	import { getPostView, POST_TYPE_VIEWS } from '$lib/postTypes';
	import { initializeEmblaForArticle } from '$lib/components/editor/plugins/Gallery/embla.js';
	import { initializeZoomForImgElements } from '$lib/components/editor/plugins/Gallery/zoom.js';
	import { addHeadingLinks } from '$lib/components/editor/plugins/Heading/headingLinks.js';

	import Satire from '$lib/components/Disclaimer/Satire.svelte';
	import NSFW from '$lib/components/Disclaimer/NSFW.svelte';
	import { DISCLAIMER_TAGS, Y_POST_TYPES } from '$lib/constants/constants';

	import '$lib/components/editor/Article.css';

	const id = page.params.id;

	/**
	 * @type {import('./$types').PageProps}
	 */
	let { data } = $props();

	const result = $derived(data.result);
	const hash = $derived(result.hash);
	const contentType = $derived(result.contentType);
	const contentLength = $derived(result.contentLength);
	const fileType = $derived.by(() => result.type || '');
	const isLink = $derived(fileType === LINK_CONTENT_TYPE);
	const url = $derived(isLink ? result.name : `${STATIC_DOMAIN}/${result.hash}`);

	const metadata = $derived.by(() => {
		if (
			typeof result.metadata !== 'object' ||
			result.metadata instanceof Array ||
			!result.metadata
		) {
			return null;
		}

		return result.metadata;
	});

	const author = $derived(result.author);
	const usedIn = $derived(result.usedIn);
	const descriptionTitle = $derived(data.descriptionTitle);
	const descriptionHTML = $derived(data.descriptionHTML);
	const linkingPosts = $derived(data.linkingPosts);

	const isSatire = $derived(data.disclaimerTags.includes(DISCLAIMER_TAGS.SATIRE));
	const isNSFW = $derived(data.disclaimerTags.includes(DISCLAIMER_TAGS.NSFW));

	let nsfwAccepted = $state(false);
	const isHidden = $derived(isNSFW && !nsfwAccepted);

	/** @param {{ title: string, rawTitle: string }} post */
	const getPostLabel = (post) => getPostView(post.title).getLabel(post.rawTitle);

	const allowModify = $derived(data.isModerator || author.name === data.session?.user?.name);

	let initialName = $derived(result.name);

	let name = $derived(initialName);

	/** @type {Error | null} */
	let error = $state(null);
	let isUpdating = $state(false);

	const updateName = async () => {
		error = null;
		isUpdating = true;

		let res;

		try {
			if (!id) {
				error = new Error('ID is unknown.');
				throw error;
			}

			if (!name || !name.length || name === result.name) {
				error = new Error('Name is unchanged or not set!');
				throw error;
			}

			res = await changeName(id, name);
		} catch (err) {
			console.error(err);
			error = new Error(err?.toString());
		} finally {
			isUpdating = false;
		}

		if (!res) {
			return;
		}

		if (res.status === 200) {
			window.location.reload();
		} else if (res.status >= 400) {
			error = await res.json();
		}
	};

	const removeContent = async () => {
		error = null;
		isUpdating = true;

		let res;
		try {
			if (!id) {
				error = new Error('ID is unknown.');
				throw error;
			}

			res = await deleteContent(id);
		} catch (err) {
			console.error(err);
			error = new Error(err?.toString());
		} finally {
			isUpdating = false;
		}

		if (!res) {
			return;
		}

		if (res.status === 200) {
			// eslint-disable-next-line svelte/no-navigation-without-resolve
			goto(`${resolve('/search')}?query=${result.name}`);
		} else if (res.status >= 400) {
			error = await res.json();
		}
	};

	const PreviewComponents = {
		image: {
			component: ImagePreview,
			props: () => ({
				src: `${STATIC_DOMAIN}/${hash}`,
				name,
			}),
		},
		video: {
			component: VideoPreview,
			props: () => ({
				src: `${STATIC_DOMAIN}/${hash}`,
				contentType: contentType,
			}),
		},
		audio: {
			component: AudioPreview,
			props: () => ({
				src: `${STATIC_DOMAIN}/${hash}`,
			}),
		},
		document: {
			component: DocumentPreview,
			props: () => ({
				src: `${STATIC_DOMAIN}/${hash}`,
				name,
			}),
		},
		link: {
			component: LinkPreview,
			props: () => ({ url }),
		},
	};

	// @ts-ignore
	const SvelteComponent = $derived(fileType && PreviewComponents[fileType]?.component);
	// @ts-ignore
	const SvelteComponentProps = $derived(fileType && PreviewComponents[fileType]?.props());

	// Re-runs when NSFW content is revealed, since it isn't rendered until accepted.
	$effect(() => {
		if (!descriptionHTML || isHidden) {
			return;
		}

		/** @type {HTMLElement | null} */
		const description = document.querySelector('main.article-root');

		if (!description) {
			return;
		}

		const cleanups = [
			initializeEmblaForArticle(description),
			initializeZoomForImgElements(description),
			addHeadingLinks(description),
		];

		return () => {
			cleanups.forEach((fn) => fn());
		};
	});

	if (browser) {
		// @ts-ignore
		BigInt.prototype.toJSON = function () {
			return { $bigint: this.toString() };
		};
	}
</script>

<svelte:head>
	<meta property="og:site_name" content="Forsen Wiki" />
	<title
		>{fileType.substring(0, 1).toUpperCase()}{fileType.substring(1)}: {name} - {isLink
			? 'External link'
			: 'Uploaded user content'} - Community Forsen Wiki</title
	>

	{#if isNSFW}
		<meta name="description" content="This page is marked as NSFW." />
		<meta property="og:description" content="This page is marked as NSFW." />
	{:else if fileType === 'image'}
		<meta name="description" content="User uploaded image on forsen.wiki." />

		<meta property="og:description" content="User uploaded image on forsen.wiki." />
		<meta property="og:image" content="{STATIC_DOMAIN}/{hash}" />

		<meta name="twitter:card" content="summary_large_image" />
		<meta name="twitter:image" content="{STATIC_DOMAIN}/{hash}" />

		{#if contentType}
			<meta property="og:image:type" content={contentType} />
		{/if}
	{:else if fileType === 'video'}
		<meta name="description" content="User uploaded video on forsen.wiki." />

		<meta property="og:description" content="User uploaded video on forsen.wiki." />
		<meta property="og:video" content="{STATIC_DOMAIN}/{hash}" />

		<meta name="twitter:card" content="player" />
		<meta name="twitter:player" content="{STATIC_DOMAIN}/{hash}" />
		<meta name="twitter:player:stream" content="{STATIC_DOMAIN}/{hash}" />

		{#if contentType}
			<meta property="og:video:type" content={contentType} />
			<meta name="twitter:player:stream:content_type" content={contentType} />
		{/if}
	{:else if isLink}
		<meta name="description" content="External link on forsen.wiki." />

		<meta property="og:description" content="External link on forsen.wiki." />
	{:else if fileType === 'audio'}
		<meta name="description" content="User uploaded audio on forsen.wiki." />

		<meta property="og:description" content="User uploaded audio on forsen.wiki." />
		<meta property="og:audio" content="{STATIC_DOMAIN}/{hash}" />

		<meta name="twitter:card" content="player" />
		<meta name="twitter:player" content="{STATIC_DOMAIN}/{hash}" />
		<meta name="twitter:player:stream" content="{STATIC_DOMAIN}/{hash}" />

		{#if contentType}
			<meta property="og:audio:type" content={contentType} />
			<meta name="twitter:player:stream:content_type" content={contentType} />
		{/if}
	{/if}
</svelte:head>

<Container class="overflow-hidden">
	<RandomButton />

	{#if error}
		<Box class="flex items-center bg-red-200! p-4 text-xl font-medium dark:text-black">
			<p>{error.message}</p>
		</Box>
	{/if}

	{#if isSatire}
		<Satire pageName={POST_TYPE_VIEWS[Y_POST_TYPES.CONTENT].pageName} />
	{/if}

	{#if isHidden}
		<NSFW onAccept={() => (nsfwAccepted = true)} />
	{:else}
		<div class="items-start gap-8 xl:flex">
			<div class="mb-4 xl:mb-0 xl:w-fit">
				<Box class="xl:max-w-3xl xl:min-w-96">
					{#if SvelteComponent && SvelteComponentProps}
						<SvelteComponent {...SvelteComponentProps} />
					{:else}
						<span>No preview available.</span>
					{/if}
				</Box>
			</div>

			<Box class="w-full overflow-hidden">
				<div class="flex flex-col gap-2 overflow-y-auto">
					<table class="table-auto">
						<tbody>
							<tr>
								<td class="p-4"><strong>Name</strong></td>
								{#if allowModify && !isLink}
									<td class="pl-4">
										<div class="mt-0.5 mr-0.5 flex">
											<input
												bind:value={name}
												type="text"
												name="query"
												class="input-color w-full py-4 placeholder:text-inherit/25"
												placeholder={result.name}
											/>
											<Button class="rounded-none! px-4" on:click={updateName} disabled={isUpdating}
												>Save</Button
											>
										</div>
									</td>
								{:else}
									<td class="p-4">{result.name}</td>
								{/if}
							</tr>
							<tr>
								<td class="p-4"><strong>{isLink ? 'Added by' : 'Uploader'}</strong></td>
								<td class="p-4"
									><Link href="/user/{author.id}" target="_blank" class="decoration-1!"
										>{author.name}</Link
									></td
								>
							</tr>
							<tr>
								<td class="p-4"><strong>Type</strong></td>
								<td class="p-4"
									>{fileType}
									{#if contentType}<strong>({contentType})</strong>{/if}</td
								>
							</tr>
							{#if contentLength}
								<tr>
									<td class="p-4"><strong>Length</strong></td>
									<td class="p-4"
										>~{Number(contentLength / 1_048_576n).toFixed(2)} MiB ({contentLength})</td
									>
								</tr>
							{/if}
							{#if metadata && Object.keys(metadata).length}
								<tr>
									<td class="p-4"><strong>Metadata</strong></td>
									<td class="p-4 wrap-break-word">
										<details>
											<summary class="cursor-pointer">Toggle expand</summary>
											<small>
												{#if metadata.mimetype}
													<div>{metadata.mimetype}</div>
												{/if}
												{#if metadata.dimensions}
													<div>{metadata.dimensions}</div>
												{/if}
											</small>
										</details>
									</td>
								</tr>
							{/if}
							<tr>
								<td class="p-4"><strong>Created at</strong></td>
								<td class="p-4" title={new Date(result.createdTimestamp).toUTCString()}
									>{new Date(result.createdTimestamp)}</td
								>
							</tr>
							<tr>
								<td class="p-4"><strong>Hash</strong></td>
								<td class="p-4">{hash}</td>
							</tr>
							<tr>
								<td class="p-4"><strong>ID</strong></td>
								<td class="p-4">{id}</td>
							</tr>
							<tr>
								<td class="p-4"><strong>Used in</strong></td>
								<td class="p-4 wrap-break-word">
									{#if usedIn.length}
										<ul>
											{#each usedIn as { post, postUpdateId, createdTimestamp } (post.title)}
												<li>
													<Link href={getPostPath(post.title)} target="_blank"
														>{getPostLabel(post)}</Link
													>
													<small title={createdTimestamp.toUTCString()}>
														since
														{#if postUpdateId}
															<Link href="/w/{post.title}/history/{postUpdateId}" target="_blank"
																>{createdTimestamp.toDateString()}</Link
															>
														{:else}
															{createdTimestamp.toDateString()}
														{/if}
													</small>
												</li>
											{/each}
										</ul>
									{:else}
										<small><i>Not used in any article.</i></small>
									{/if}
								</td>
							</tr>
							<tr>
								<td class="p-4"><strong>Linking here</strong></td>
								<td class="p-4 wrap-break-word">
									{#if linkingPosts.length}
										<ul>
											{#each linkingPosts as post (post.title)}
												<li>
													<Link href={getPostPath(post.title)} target="_blank"
														>{getPostLabel(post)}</Link
													>
												</li>
											{/each}
										</ul>
									{:else}
										<small><i>No articles or content descriptions link here.</i></small>
									{/if}
								</td>
							</tr>
							<tr>
								<td class="p-4"><strong>URL</strong></td>
								<td class="p-4 wrap-break-word">
									<Link href={url} target="_blank" rel="noopener noreferrer nofollow">{url}</Link>
								</td>
							</tr>
						</tbody>
					</table>
				</div>
			</Box>
		</div>

		<Box class="flex flex-col gap-4 p-4">
			<header class="forsen-wiki-theme-border flex items-center gap-2 border-b-2 pb-2">
				<h2 class="grow text-2xl font-bold">Description</h2>

				{#if descriptionHTML}
					<LinkButton href="/w/{descriptionTitle}/history" class="flex items-center gap-2 text-sm">
						<HistoryIcon size="16" /><span class="hidden md:inline">History</span>
					</LinkButton>
				{/if}

				<LinkButton
					href="/w/{descriptionTitle}/edit"
					reload
					class="flex items-center gap-2 text-sm"
				>
					<SquarePenIcon size="16" /><span class="hidden md:inline"
						>{descriptionHTML ? 'Edit' : 'Add'} description</span
					>
				</LinkButton>
			</header>

			{#if descriptionHTML}
				<main class="article-root prose dark:prose-invert max-w-[unset] wrap-break-word">
					<Article html={descriptionHTML} />
				</main>
			{:else}
				<p>
					<i>No description yet.</i> Describe where this is originally from by using a link, or add links
					to related content on the wiki.
				</p>
			{/if}
		</Box>
	{/if}

	{#if allowModify && !data.isWikiLink}
		<div class="flex items-center gap-4">
			<Button on:click={removeContent} disabled={isUpdating || usedIn.length > 0}
				><Trash2Icon /> Delete</Button
			>
			{#if usedIn.length}
				<small>Used in articles, remove it from them before deleting.</small>
			{/if}
		</div>
	{/if}
</Container>
