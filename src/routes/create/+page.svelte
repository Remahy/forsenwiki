<script>
	import { getContext, onMount } from 'svelte';
	import { FileUpIcon } from '@lucide/svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { browser } from '$app/env';

	import { localStore } from '#lib/localStore.svelte.ts';
	import { resetArticle } from '#lib/utils/indexedDb/article.js';
	import { resetContent } from '#lib/utils/indexedDb/content.js';
	import { createPost } from '#lib/api/posts/index.js';
	import Box from '#lib/components/Box.svelte';
	import Button from '#lib/components/Button.svelte';
	import Clown from '#lib/components/Clown.svelte';
	import Link from '#lib/components/Link.svelte';
	import Spinner from '#lib/components/Spinner.svelte';
	import Editor from '#lib/components/editor/editor.svelte';
	import Container from '#lib/components/Container.svelte';
	import TagSelect from '#lib/components/Disclaimer/TagSelect.svelte';
	import DraftTools from '#lib/components/editor/DraftTools.svelte';
	import { sanitizeTitle } from '#lib/components/editor/utils/sanitizeTitle.js';
	import { WIKI_PATH, Y_POST_TYPES } from '#lib/constants/constants.js';
	import { uploadImages } from '#lib/s3/uploadContentHandlers.js';
	import { uploadModal } from '#lib/stores/modal.js';
	import UploadingContentModal from '#lib/components/UploadingContentModal.svelte';
	import { resetUploadingContentModalGlobals } from '#lib/components/uploadingContentModalGlobals.svelte.js';
	import { runValidations } from '#lib/components/editor/validations/index.js';
	import { editorGlobals } from '#lib/components/editor/editorGlobals.svelte.js';
	import EditorError from '#lib/components/editor/EditorError.svelte';
	import { SITE_NAME } from '#lib/environment/wiki.js';

	const id = 'new';

	const { initialUpdate } = page.data;

	/** @type {EditorErrorValue | null} */
	let error = $state(null);

	let title = localStore('lastTitle', '');

	/** @type {string[]} */
	let disclaimerTags = $state([]);

	/** @type {ComposerWritable} */
	const c = getContext('COMPOSER');
	let composer = $derived($c);
	let editor = $derived(composer?.getEditor?.());
	let canEdit = $derived(!!editor && editorGlobals.isEditable);

	let titleError = $derived.by(() => {
		const rawTitle = title.value;
		if (rawTitle.length === 0) {
			return new Error('No title set!');
		}

		const { sanitized } = sanitizeTitle(rawTitle);
		if (sanitized.length === 0) {
			return new Error('Illegal title.');
		}

		return null;
	});

	const y = getContext('YDOC');
	let yjsDocMap = $derived($y);

	/** @type {Writable<YDOCPERSISTENCE>} */
	const p = getContext('YDOCPERSISTENCE');
	let persistence = $derived($p);

	let isUploading = $state(false);

	const unsetError = () => {
		error = null;
	};

	const reset = async (reload = true) => {
		isUploading = true;

		try {
			await resetArticle(id);
			await resetContent(id);
			title.value = '';
			isUploading = false;

			if (reload) {
				window.location.reload();
			}
		} catch (err) {
			console.error(err);
			if (err instanceof Error) {
				error = err;
				return;
			}

			error = new Error('Unknown error occurred while trying to delete draft cache.');
		}
	};

	const submit = async () => {
		if (!yjsDocMap) {
			return;
		}

		if (!canEdit) {
			return;
		}

		const editor = composer?.getEditor();

		if (!editor) {
			return;
		}

		isUploading = true;

		const allowMissingArticles = error?.missingArticleIds;

		/** @type {Response?} */
		let res = null;

		try {
			if (!title.value) {
				throw new Error('No title set.');
			}

			await runValidations(editor);

			uploadModal.set({ isOpen: true, component: UploadingContentModal });

			// Upload images to S3.
			await uploadImages(editor, id);

			res = await editor.read(() =>
				createPost({
					title: title.value,
					type: Y_POST_TYPES.ARTICLE,
					yDoc: yjsDocMap,
					disclaimerTags,
					allowMissingArticles,
				})
			);
		} catch (err) {
			console.error(err);
			error = err instanceof Error ? err : new Error(String(err));
			$uploadModal.isOpen = false;
		} finally {
			isUploading = false;
		}

		if (!res) {
			return;
		}

		if (res.status === 200) {
			await persistence.saved();
			title.value = '';

			const json = await res.json();
			const { title: serverUrlTitle /* postUpdate: { id } */ } = json;

			await reset(false);

			goto(resolve(`/w/[title]`, { title: serverUrlTitle }));
		} else if (res.status >= 400) {
			const json = await res.json();
			error = { status: res.status, statusText: res.statusText, ...json };
		}

		$uploadModal.isOpen = false;
		resetUploadingContentModalGlobals();
	};

	onMount(() => {
		c.subscribe((composer) => {
			if (composer === null) {
				return;
			}

			const editor = composer.getEditor();

			editor.registerTextContentListener(() => {
				unsetError();
			});
		});
	});
</script>

<svelte:head>
	<title>Creating new article for {SITE_NAME}</title>
	<meta name="description" content="Start writing about games and sh..." />
</svelte:head>

<Container>
	{#if page.data.banMessage}
		<EditorError error={new Error(page.data.banMessage)} />
	{/if}

	<Box class="p-4">
		<p>
			Creating a new article.
			<span class="font-bold">Your article drafts are automatically saved locally.</span>
		</p>
	</Box>

	<label>
		<span class="font-bold">Title <small>(Must be unique, keep it short.)</small></span>
		<input
			oninput={unsetError}
			required
			class="w-full rounded-sm p-2 {titleError ? 'bg-red-200!' : ''} input-color"
			bind:value={title.value}
		/>
		{#if titleError}
			<strong class="text-red-600 dark:text-red-500">{titleError.message}</strong>
		{:else}
			<small
				><span class="font-bold">URL:</span>
				<span>{WIKI_PATH}{sanitizeTitle(title.value).sanitized}</span></small
			>
		{/if}
	</label>

	<Box class="p-4">
		<TagSelect bind:disclaimerTags onchange={unsetError} />
	</Box>

	{#if browser}
		<Editor update={null} {id} {initialUpdate} />
	{/if}

	{#if error}
		<EditorError {error} {editor} />
	{/if}

	<Box class="flex items-center gap-4 p-2">
		<small class="grow">
			Make sure you read the <Link href="/terms" target="tos">Terms & Conditions</Link>. Anyone can
			edit this article once it's submitted. Don't complain if your article is modified or deleted. <Clown
			/>
		</small>

		{#if page.data.session?.user}
			<Button
				disabled={!canEdit ||
					isUploading ||
					!!page.data.banMessage ||
					(error && !error.missingArticleIds)}
				on:click={submit}
				title="Submit"
			>
				{#if isUploading}
					<Spinner />
				{/if}

				<span class="hidden lg:inline" id="submit">Submit</span>
				<FileUpIcon class="inline min-w-6 lg:hidden" />
			</Button>
		{:else}
			<span class="forsen-wiki-theme-border border p-2">Login to submit.</span>
		{/if}
	</Box>

	<DraftTools
		{editor}
		isResetDisabled={!canEdit || isUploading || !!error}
		isLoading={isUploading}
		onReset={() => reset()}
	/>
</Container>
