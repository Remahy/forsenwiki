<script>
	import { untrack } from 'svelte';
	import { ChevronLeftIcon, XIcon } from '@lucide/svelte';
	import Button from '$lib/components/Button.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import Link from '$lib/components/Link.svelte';
	import Select from '$lib/components/Select.svelte';
	import { modal } from '$lib/stores/modal';
	import { IMAGE_MIN_HEIGHT, IMAGE_MIN_WIDTH } from '$lib/constants/image';
	import { SEARCH_ORDERS } from '$lib/constants/search';
	import { loadContent, saveContent } from '$lib/utils/indexedDb/content';
	import { validateContent } from '$lib/api/content';
	import { ErrorWithCode } from '$lib/errors/ErrorWithCode';
	import { getImageCacheURL } from '$lib/utils/getImageCacheURL';
	import { mimetypes } from '$lib/s3/limits';
	import SearchPicker from '$lib/components/Search/Picker/SearchPicker.svelte';
	import ImageResult from '$lib/components/Search/Picker/ImageResult.svelte';
	import { createPagedSearch } from '$lib/components/Search/Picker/pagedSearch.svelte';
	import { IMAGE_OFF, LUCIDE_ICON_LOADER } from '../../plugins/Image/Image';
	import { handleNewImage } from '../../utils/handleNewImage';
	import { createFileUploadObject } from '../../utils/fileUploadObject';
	import { editorGlobals } from '../../editorGlobals.svelte';
	import { FileErrorCodes } from '../../utils/handleNewFile';

	/**
	 * @typedef {import('$lib/api/search').SearchResult} SearchResult
	 * @typedef {'browse' | 'upload' | 'details'} Step
	 */

	const id = $derived(editorGlobals.articleId);

	/**
	 * @typedef {Object} Props
	 * @property {string} [src]
	 * @property {number | 'inherit'} [width]
	 * @property {number | 'inherit'} [height]
	 * @property {(data: import('../../plugins/Image/Image').ImagePayload) => void} onSubmit
	 */

	/** @type {Props} */
	let {
		src = '',
		width = $bindable(IMAGE_MIN_WIDTH),
		height = $bindable(IMAGE_MIN_HEIGHT),
		onSubmit,
	} = $props();

	/** @type {Step} */
	let step = $state(untrack(() => (src ? 'details' : 'browse')));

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

	/** @type {SearchResult | null} */
	let selection = $state(null);

	/** @type {HTMLInputElement | null} */
	let inputElement = $state(null);

	let isLoading = $state(false);
	let error = $state('');

	let originalImageWidth = $state(0);
	let originalImageHeight = $state(0);
	let keepAspectRatio = $state(true);

	let searchQuery = $state('');
	/** @type {import('$lib/constants/search').SearchOrder} */
	let orderBy = $state('relevance');

	const search = createPagedSearch(() =>
		step === 'browse'
			? { query: searchQuery.trim(), types: ['content'], contentTypes: ['image'], orderBy }
			: null
	);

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
		contentId = result.id;
		step = 'details';
	};

	/** @param {SearchResult} result */
	const onpick = (result) => {
		if (selection?.id === result.id) {
			handleInternalImage(result);
			return;
		}

		selection = result;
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
				step = 'details';
				return;
			}

			if (imageData.file) {
				newFile = imageData.file;
				newSrc = imageData.src;
				newSrcName = imageData.name;
				newHash = imageData.hash;
				contentId = null;
				step = 'details';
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

	const onWidthInput = () => {
		if (keepAspectRatio && originalImageWidth && typeof width === 'number') {
			height = Math.round((width * originalImageHeight) / originalImageWidth);
		}
	};

	const onHeightInput = () => {
		if (keepAspectRatio && originalImageHeight && typeof height === 'number') {
			width = Math.round((height * originalImageWidth) / originalImageHeight);
		}
	};

	const cancel = () => {
		$modal.isOpen = false;
	};

	const handleSubmit = async () => {
		if (newHash && newFile) {
			try {
				const fileUploadObject = await createFileUploadObject(
					newFile,
					newSrcName || 'Uploaded image',
					newHash
				);

				const res = await validateContent([fileUploadObject]);

				if (res.status !== 200) {
					const errorJSON = await res.json();

					/** @type {Array<{ index: number, message: string }>} */
					const errors = JSON.parse(errorJSON.message);

					// -1 index means global error.
					error =
						errors[0].index === -1
							? errors[0].message
							: errors.map(({ message }) => message).join('\n');

					throw new Error('Error with image validation');
				}
			} catch (err) {
				console.error(err);
				return;
			}

			await saveContent(
				id,
				newHash,
				new File([newFile], newSrcName || 'Uploaded image', { type: newFile.type })
			);
			onSubmit({ src: newHash, width: Number(width), height: Number(height) });
		} else if (newSrc || src) {
			onSubmit({ src: newSrc || src, width: Number(width), height: Number(height) });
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

<div class="modal-color pointer-events-auto relative p-0">
	<header class="forsen-wiki-theme-border flex items-center justify-between border-b p-6">
		<h1 class="text-xl font-semibold lg:text-2xl">{src ? 'Edit image' : 'Insert image'}</h1>
		<Button class="ml-auto inline-flex items-center rounded-lg" on:click={cancel}>
			<XIcon />
		</Button>
	</header>

	<main class="forsen-wiki-theme-border flex flex-col gap-6 overflow-hidden border-b p-6">
		{#if step !== 'details'}
			<div class="flex" role="group" aria-label="Image source">
				<Button
					aria-pressed={step === 'browse'}
					class="grow rounded-r-none! {step === 'browse' ? '' : 'opacity-50'}"
					on:click={() => (step = 'browse')}>Browse wiki</Button
				>
				<Button
					aria-pressed={step === 'upload'}
					class="grow rounded-l-none! {step === 'upload' ? '' : 'opacity-50'}"
					on:click={() => (step = 'upload')}>Upload new</Button
				>
			</div>
		{/if}

		{#if step === 'browse'}
			<SearchPicker
				{search}
				{onpick}
				bind:query={searchQuery}
				label="Search images"
				placeholder="Search by name, uploader or article"
				listLabel={orderBy === 'asc' ? 'Oldest images' : 'Newest images'}
				emptyText="No images found."
				listClass="grid grid-cols-2 gap-2 sm:grid-cols-4"
				isSelected={(/** @type {SearchResult} */ result) => selection?.id === result.id}
			>
				{#snippet filters()}
					<label class="flex items-center">
						<span class="sr-only">Sort</span>
						<Select title="Sort" class="min-h-10.5" bind:value={orderBy}>
							{#each SEARCH_ORDERS as { value, label } (value)}
								<option {value}>{label}</option>
							{/each}
						</Select>
					</label>
				{/snippet}

				{#snippet option(/** @type {SearchResult} */ result)}
					<ImageResult {result} />
				{/snippet}
			</SearchPicker>
		{/if}

		{#if step === 'upload'}
			<label class="flex flex-col gap-2">
				<strong>New image</strong>
				<input
					type="file"
					accept={mimetypes.image.flatMap((v) => v).join(', ')}
					class="forsen-wiki-theme-border rounded-sm border p-2"
					oninput={handleInputChange}
					bind:this={inputElement}
				/>
			</label>

			{#if isLoading}
				<div><Spinner /></div>
			{/if}
		{/if}

		{#if step === 'details'}
			<div class="flex flex-wrap gap-4">
				<figure
					class="forsen-wiki-theme-border bg-dark m-0 flex min-h-50 w-72 max-w-full items-center justify-center border bg-slate-100"
				>
					{#await previewImage}
						<img class="animate-spin rounded-full" src={LUCIDE_ICON_LOADER} alt="" />
					{:then result}
						<img src={result} alt="Preview" class="max-h-72" onload={onPreviewLoad} />
					{/await}
				</figure>

				<div class="flex min-w-0 grow basis-48 flex-col gap-2 text-sm">
					{#if newSrcName && !isNameEditable}
						<strong class="text-base break-words">{newSrcName}</strong>
					{/if}
					{#if originalImageWidth}
						<span>Original size {originalImageWidth}x{originalImageHeight}</span>
					{/if}
					{#if contentId}
						<Link href="/content/{contentId}" target="_blank">Open content page</Link>
					{/if}
					<span class="grow"></span>
					<Button class="self-start" on:click={() => (step = 'browse')}>
						<ChevronLeftIcon size="16" /> Change image
					</Button>
				</div>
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

			<div class="flex flex-col gap-2">
				<div class="flex gap-4">
					<label class="inline-flex grow flex-col gap-2">
						<span><strong>Width</strong></span>
						<input
							type="number"
							placeholder="Inherit"
							class="input-color w-full rounded-sm p-2"
							bind:value={width}
							oninput={onWidthInput}
						/>
					</label>
					<label class="inline-flex grow flex-col gap-2">
						<span><strong>Height</strong></span>
						<input
							type="number"
							placeholder="Inherit"
							class="input-color w-full rounded-sm p-2"
							bind:value={height}
							oninput={onHeightInput}
						/>
					</label>
				</div>
				<label class="flex items-center gap-2">
					<input type="checkbox" bind:checked={keepAspectRatio} />
					Keep aspect ratio
				</label>
			</div>
		{/if}

		{#if error}
			<span class="font-bold text-red-700">{error}</span>
		{/if}
	</main>

	<footer class="flex items-center gap-2 p-6">
		{#if step === 'browse'}
			<span class="min-w-0 grow truncate text-sm">
				{selection?.rawTitle ?? ''}
			</span>
			<Button on:click={cancel}>Cancel</Button>
			<Button disabled={!selection} on:click={() => selection && handleInternalImage(selection)}
				>Next</Button
			>
		{:else}
			<Button class="ml-auto" on:click={cancel}>Cancel</Button>
			<Button on:click={handleSubmit} disabled={step !== 'details' || isLoading || !(newSrc || src)}
				>{src ? 'Save' : 'Insert'}</Button
			>
		{/if}
	</footer>
</div>
