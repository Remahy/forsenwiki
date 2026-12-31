<script>
	import { untrack } from 'svelte';

	import { modal } from '#lib/stores/modal.js';
	import Button from '#lib/components/Button.svelte';
	import Link from '#lib/components/Link.svelte';
	import ToggleButtons from '#lib/components/ToggleButtons.svelte';
	import { STATIC_DOMAIN } from '#lib/environment/environment.js';
	import UploadContent from '#lib/components/Search/UploadContent.svelte';
	import {
		handleUploadContentSubmit,
		uploadContentState,
	} from '#lib/components/Search/uploadContentState.svelte.js';
	import SearchPicker from '#lib/components/Search/Picker/SearchPicker.svelte';
	import ContentResult from '#lib/components/Search/Picker/ContentResult.svelte';
	import {
		createKappaWikiSearch,
		createPagedSearch,
	} from '#lib/components/Search/Picker/pagedSearch.svelte.js';
	import { createContentByHash } from '#lib/components/content/contentByHash.svelte.js';
	import SizeFields from '../SizeFields.svelte';
	import MediaModal from '../MediaModal.svelte';
	import AltTextField from '../AltTextField.svelte';

	/**
	 * @typedef {import('#lib/s3/limits.js').MimetypeType} MimetypeType
	 * @typedef {import('#lib/api/search/index.js').SearchResult} SearchResult
	 * @typedef {number | 'inherit' | null | undefined} Size
	 */

	/**
	 * @typedef {Object} Props
	 * @property {string} [src]
	 * @property {string} [fileType]
	 * @property {string} [altText]
	 * @property {Size} [width]
	 * @property {Size} [height]
	 * @property {boolean} [isInGallery]
	 * @property {(data: import('../../plugins/VideoEmbed/VideoEmbed').VideoEmbedPayload) => void} onSubmit
	 */

	/** @type {Props} */
	let {
		src = '',
		fileType = '',
		altText = $bindable(''),
		width = $bindable('inherit'),
		height = $bindable('inherit'),
		isInGallery = false,
		onSubmit,
	} = $props();

	const TYPE_FILTERS = [
		{ value: 'all', label: 'All', contentTypes: ['video', 'audio'] },
		{ value: 'video', label: 'Videos', contentTypes: ['video'] },
		{ value: 'audio', label: 'Audio', contentTypes: ['audio'] },
	];

	/** @type {'browse' | 'upload'} */
	let source = $state('browse');
	let typeFilter = $state('all');
	let searchQuery = $state('');
	/** @type {import('#lib/constants/search.js').SearchOrder} */
	let orderBy = $state('relevance');

	let video = $state(
		untrack(() => ({
			src,
			name: '',
			id: '',
			fileType: /** @type {MimetypeType | undefined} */ (fileType || undefined),
		}))
	);

	let originalWidth = $state(0);
	let originalHeight = $state(0);

	const displayFileType = $derived(video.fileType || 'video');

	const existingContent = createContentByHash(() => (video.id ? null : video.src));
	const contentPageId = $derived(video.id || existingContent.current?.id);
	const displayName = $derived(video.name || existingContent.current?.name);

	const getSearchParams = () =>
		source === 'browse'
			? {
					query: searchQuery.trim(),
					types: ['content'],
					contentTypes: TYPE_FILTERS.find(({ value }) => value === typeFilter)?.contentTypes ?? [],
					orderBy,
				}
			: null;

	const search = createPagedSearch(getSearchParams);
	const kappaWiki = createKappaWikiSearch(getSearchParams);

	/** @param {SearchResult} result */
	const onpick = (result) => {
		video = {
			src: result.title,
			name: result.rawTitle,
			id: result.wikis ? '' : result.id,
			fileType: result.fileType,
		};
		width = 'inherit';
		height = 'inherit';
		originalWidth = 0;
		originalHeight = 0;
	};

	/** @param {Event} event */
	const onPreviewLoad = (event) => {
		const element = /** @type {HTMLVideoElement} */ (event.currentTarget);
		originalWidth = element.videoWidth;
		originalHeight = element.videoHeight;
	};

	/** @param {Size} size */
	const getSize = (size) => (typeof size === 'number' && size > 0 ? size : 'inherit');

	const handleSubmit = () => {
		onSubmit({
			src: video.src,
			fileType: video.fileType,
			altText,
			width: getSize(width),
			height: getSize(height),
		});

		$modal.isOpen = false;
	};

	const handleUpload = async () => {
		const names = uploadContentState.content.map(({ name }) => name);

		await handleUploadContentSubmit();

		if (!uploadContentState.error && names.length) {
			searchQuery = names[0];
			source = 'browse';
		}
	};
</script>

<MediaModal
	title="Edit {displayFileType}"
	bind:source
	isSaveDisabled={!video.src || uploadContentState.isLoading}
	onsave={handleSubmit}
>
	{#snippet browse()}
		<SearchPicker
			{search}
			{kappaWiki}
			{onpick}
			bind:query={searchQuery}
			bind:orderBy
			label="Search videos and audio"
			placeholder="Name or uploader"
			emptyText="No videos or audio found."
			isSelected={(/** @type {SearchResult} */ result) => result.title === video.src}
		>
			{#snippet filters()}
				<ToggleButtons
					options={TYPE_FILTERS}
					bind:value={typeFilter}
					label="Show"
					buttonClass="flex-1"
				/>
			{/snippet}

			{#snippet option(/** @type {SearchResult} */ result, linkTabIndex)}
				<ContentResult {result} {linkTabIndex} />
			{/snippet}
		</SearchPicker>
	{/snippet}

	{#snippet upload()}
		<p>Videos and audio are uploaded to the wiki before they can be used.</p>
		<div class="forsen-wiki-theme-outline flex flex-col gap-6 p-6">
			<UploadContent />
			<Button
				on:click={handleUpload}
				disabled={!uploadContentState.content.length || uploadContentState.isLoading}>Upload</Button
			>
		</div>
	{/snippet}

	{#snippet details()}
		{#if video.src}
			{#key video.src}
				{#if video.fileType === 'audio'}
					<audio controls class="w-full" src="{STATIC_DOMAIN}/{video.src}"></audio>
				{:else}
					<video controls class="max-h-64 w-full bg-black" onloadedmetadata={onPreviewLoad}>
						<source src="{STATIC_DOMAIN}/{video.src}" />
					</video>
				{/if}
			{/key}

			<div class="flex flex-col gap-1 text-sm">
				{#if displayName}
					<strong class="text-base wrap-break-word">{displayName}</strong>
				{/if}
				{#if originalWidth}
					<span>Original size {originalWidth}x{originalHeight}</span>
				{/if}
				{#if contentPageId}
					<Link href="/content/{contentPageId}" target="_blank">Open content page</Link>
				{/if}
			</div>

			<AltTextField bind:value={altText} />

			{#if !isInGallery}
				<SizeFields bind:width bind:height {originalWidth} {originalHeight} />
			{/if}
		{:else}
			<p class="text-sm">No {displayFileType} selected.</p>
		{/if}
	{/snippet}
</MediaModal>
