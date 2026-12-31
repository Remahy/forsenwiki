<script>
	import Spinner from '#lib/components/Spinner.svelte';
	import Link from '#lib/components/Link.svelte';
	import { modal } from '#lib/stores/modal.js';
	import { IMAGE_MIN_HEIGHT, IMAGE_MIN_WIDTH } from '#lib/constants/image.js';
	import { loadContent, saveContent } from '#lib/utils/indexedDb/content.js';
	import { validateContent } from '#lib/api/content/index.js';
	import { ErrorWithCode } from '#lib/errors/ErrorWithCode.js';
	import { getImageCacheURL } from '#lib/utils/getImageCacheURL.js';
	import { getPageLimits } from '#lib/s3/pageLimits.js';
	import SearchPicker from '#lib/components/Search/Picker/SearchPicker.svelte';
	import ImageResult from '#lib/components/Search/Picker/ImageResult.svelte';
	import {
		createKappaWikiSearch,
		createPagedSearch,
	} from '#lib/components/Search/Picker/pagedSearch.svelte.js';
	import { createContentByHash } from '#lib/components/content/contentByHash.svelte.js';
	import { IMAGE_OFF, LUCIDE_ICON_LOADER } from '../../plugins/Image/Image';
	import { handleNewImage } from '../../utils/handleNewImage';
	import SizeFields from '../SizeFields.svelte';
	import MediaModal from '../MediaModal.svelte';
	import AltTextField from '../AltTextField.svelte';
	import { createFileUploadObject } from '../../utils/fileUploadObject';
	import { editorGlobals } from '../../editorGlobals.svelte';
	import { FileErrorCodes } from '#lib/constants/fileErrorCodes.js';

	/**
	 * @typedef {import('#lib/api/search/index.js').SearchResult} SearchResult
	 */

	const id = $derived(editorGlobals.articleId);

	/**
	 * @typedef {Object} Props
	 * @property {string} [src]
	 * @property {string} [altText]
	 * @property {number | 'inherit'} [width]
	 * @property {number | 'inherit'} [height]
	 * @property {(data: import('../../plugins/Image/Image').ImagePayload) => void} onSubmit
	 */

	/** @type {Props} */
	let {
		src = '',
		altText = $bindable(''),
		width = $bindable(IMAGE_MIN_WIDTH),
		height = $bindable(IMAGE_MIN_HEIGHT),
		onSubmit,
	} = $props();

	/** @type {'browse' | 'upload'} */
	let source = $state('browse');

	/** @type {{ file: File, hash: string, url: string }?} */
	let loadedImage = $state(null);
	let autoSaved = $state(false);
	let newSrc = $state('');
	/** @type {string?} */
	let newSrcName = $state(null);
	/** @type {File | null} */
	let newFile = $state(null);
	let newHash = $state('');
	/** @type {string | null} */
	let contentId = $state(null);

	/** @type {HTMLInputElement | null} */
	let inputElement = $state(null);

	let isLoading = $state(false);
	let error = $state('');

	let originalImageWidth = $state(0);
	let originalImageHeight = $state(0);

	let searchQuery = $state('');
	/** @type {import('#lib/constants/search.js').SearchOrder} */
	let orderBy = $state('relevance');

	const getSearchParams = () =>
		source === 'browse'
			? { query: searchQuery.trim(), types: ['content'], contentTypes: ['image'], orderBy }
			: null;

	const search = createPagedSearch(getSearchParams);
	const kappaWiki = createKappaWikiSearch(getSearchParams);

	let previewImage = $derived.by(async () => {
		let value = newSrc || src;

		if (value.startsWith('https://') || value.startsWith('data:')) {
			return value;
		}

		const image = await loadContent(id, value);

		if (image) {
			loadedImage = image;
			newSrcName = image.file.name;
			return image.url;
		}

		if (value) {
			return getImageCacheURL(value).toString();
		}

		console.error('Failed loading image from IndexedDb');
		return IMAGE_OFF;
	});

	const existingContent = createContentByHash(() => (contentId ? null : newSrc || src));
	const contentPageId = $derived(contentId ?? existingContent.current?.id);
	const displayName = $derived(newSrcName || existingContent.current?.name);

	/** @param {SearchResult} result */
	const handleInternalImage = (result) => {
		width = 'inherit';
		height = 'inherit';
		originalImageWidth = 0;
		originalImageHeight = 0;
		newSrc = result.title;
		newSrcName = result.rawTitle;
		newHash = result.title;
		newFile = null;
		contentId = result.wikis ? null : result.id;
	};

	/** @param {Event} event */
	const handleInputChange = async (event) => {
		error = '';

		const file = /** @type {HTMLInputElement} */ (event.currentTarget).files?.[0];
		if (!file) {
			return;
		}

		isLoading = true;

		try {
			const imageData = await handleNewImage(file);

			originalImageWidth = imageData.width;
			originalImageHeight = imageData.height;
			width = 'inherit';
			height = 'inherit';

			// Already uploaded to the wiki.
			if (imageData.linkType === 'internal') {
				newSrc = imageData.hash;
				newSrcName = imageData.name;
				newHash = imageData.hash;
				newFile = null;
				contentId = null;
				return;
			}

			if (imageData.file) {
				newFile = imageData.file;
				newSrc = imageData.src;
				newSrcName = imageData.name;
				newHash = imageData.hash;
				contentId = null;
			}
		} catch (err) {
			console.error(err);
			if (err instanceof ErrorWithCode) {
				error = err.message;
				switch (err.code) {
					case FileErrorCodes.TOO_LARGE:
					case FileErrorCodes.INVALID_IMAGE:
					case FileErrorCodes.DIMENSIONS_TOO_LARGE:
						if (inputElement) {
							inputElement.value = '';
						}
						newSrc = '';
						break;
				}
			}
		} finally {
			isLoading = false;
		}
	};

	/** @param {Event} event */
	const onPreviewLoad = (event) => {
		const image = /** @type {HTMLImageElement} */ (event.currentTarget);
		if (!originalImageWidth && image.src !== LUCIDE_ICON_LOADER) {
			originalImageWidth = image.naturalWidth;
			originalImageHeight = image.naturalHeight;
		}
	};

	/**
	 * Null if the server can't check it now, saving the article checks it again.
	 * @param {FileUpload} file
	 * @returns {Promise<string | null>}
	 */
	const getRefusal = async (file) => {
		try {
			const res = await validateContent([file]);

			if (res.status !== 400) {
				return null;
			}

			/** @type {Array<{ message: string }>} */
			const errors = JSON.parse((await res.json()).message);

			return errors.map(({ message }) => message).join('\n');
		} catch (err) {
			console.error(err);
			return null;
		}
	};

	const handleSubmit = async () => {
		if (newHash && newFile) {
			const fileUploadObject = await createFileUploadObject(
				newFile,
				newSrcName || 'Uploaded image',
				newHash
			);
			const refusal = await getRefusal(fileUploadObject);

			if (refusal) {
				error = refusal;
				return;
			}

			await saveContent(
				id,
				newHash,
				new File([newFile], newSrcName || 'Uploaded image', { type: newFile.type })
			);
			onSubmit({ src: newHash, altText, width: Number(width), height: Number(height) });
		} else if (newSrc || src) {
			onSubmit({ src: newSrc || src, altText, width: Number(width), height: Number(height) });
		}

		$modal.isOpen = false;
	};

	/** @type {NodeJS.Timeout | undefined} */
	let timer;
	const onNameChange = () => {
		clearTimeout(timer);
		autoSaved = false;

		if (!loadedImage || newHash || newFile) {
			return;
		}

		let img = loadedImage;

		timer = setTimeout(async () => {
			const renamedFile = new File([img.file], newSrcName || 'Uploaded image', {
				type: img.file.type,
			});
			await saveContent(id, img.hash, renamedFile);
			autoSaved = true;
		}, 500);
	};

	const isNameEditable = $derived(!!newFile || (!!loadedImage && !newHash));
</script>

<MediaModal
	title={src ? 'Edit image' : 'Insert image'}
	bind:source
	saveLabel={src ? 'Save' : 'Insert'}
	isSaveDisabled={isLoading || !(newSrc || src)}
	onsave={handleSubmit}
>
	{#snippet browse()}
		<SearchPicker
			{search}
			{kappaWiki}
			onpick={handleInternalImage}
			bind:query={searchQuery}
			bind:orderBy
			label="Search images"
			placeholder="Name or uploader"
			emptyText="No images found."
			listClass="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4"
			isSelected={(/** @type {SearchResult} */ result) => result.title === (newSrc || src)}
		>
			{#snippet option(/** @type {SearchResult} */ result, linkTabIndex)}
				<ImageResult {result} {linkTabIndex} />
			{/snippet}
		</SearchPicker>
	{/snippet}

	{#snippet upload()}
		<label class="flex flex-col gap-2">
			<strong>New image</strong>
			<input
				type="file"
				accept={getPageLimits()?.image.types.join(', ') ?? 'image/*'}
				class="forsen-wiki-theme-border rounded-sm border p-2"
				oninput={handleInputChange}
				bind:this={inputElement}
			/>
		</label>

		{#if isLoading}
			<div><Spinner /></div>
		{/if}
	{/snippet}

	{#snippet details()}
		{#if newSrc || src}
			<figure
				class="forsen-wiki-theme-border bg-dark m-0 flex min-h-40 items-center justify-center border bg-slate-100"
			>
				{#await previewImage}
					<img class="animate-spin rounded-full" src={LUCIDE_ICON_LOADER} alt="" />
				{:then result}
					<img src={result} alt="Preview" class="max-h-64" onload={onPreviewLoad} />
				{/await}
			</figure>

			<div class="flex flex-col gap-1 text-sm">
				{#if displayName && !isNameEditable}
					<strong class="text-base wrap-break-word">{displayName}</strong>
				{/if}
				{#if originalImageWidth}
					<span>Original size {originalImageWidth}x{originalImageHeight}</span>
				{/if}
				{#if contentPageId}
					<Link href="/content/{contentPageId}" target="_blank">Open content page</Link>
				{/if}
			</div>

			{#if isNameEditable && typeof newSrcName === 'string'}
				<label class="flex flex-col gap-2">
					<div>
						<strong>File name</strong>
						<small class={newSrcName.length > 80 ? 'font-bold text-red-500' : ''}
							>Max length 80 characters</small
						>
					</div>
					<input
						class="input-color rounded-sm p-2"
						bind:value={newSrcName}
						oninput={onNameChange}
						maxlength="80"
					/>
					{#if autoSaved}
						<div class="rounded-md bg-emerald-500/25 p-2">
							<small>Successfully modified name.</small>
						</div>
					{/if}
				</label>
			{/if}

			<AltTextField bind:value={altText} />

			<SizeFields
				bind:width
				bind:height
				originalWidth={originalImageWidth}
				originalHeight={originalImageHeight}
			/>
		{:else}
			<p class="text-sm">No image selected.</p>
		{/if}

		{#if error}
			<span class="font-bold text-red-700">{error}</span>
		{/if}
	{/snippet}
</MediaModal>
