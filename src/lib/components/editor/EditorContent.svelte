<script>
	import './Article.css';

	import { getAllContexts, getContext, onDestroy, onMount } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import {
		buildEditorFromExtensions,
		configExtension,
		getExtensionDependencyFromEditor,
	} from '@lexical/extension';
	import { createYCollabConfig, YCollabExtension } from '@lexical/y';

	import { fromSignal } from '#lib/utils/fromSignal.svelte.js';
	import { yCollabInput } from '#lib/y/config.js';
	import { attachDraft } from '#lib/y/drafts.js';
	import { EDITOR_IS_EDITABLE } from '#lib/constants/constants.js';
	import { setEditor } from './context';
	import { SvelteDecoratorsExtension } from './core/registerSvelteDecorators.svelte';
	import EditorModal from '../EditorModal.svelte';
	import Toolbar from './toolbar/index.svelte';
	import TreeviewWrapper from './toolbar/TreeviewWrapper.svelte';
	import MobileToolbar from './toolbar/MobileToolbar.svelte';
	import Footer from './footer/index.svelte';
	import { articleExtension, editableTheme } from './config/article';
	import { editorExtension } from './config/editor';
	import { ImageExtension } from './plugins/Image/ImageExtension';
	import { editorGlobals } from './editorGlobals.svelte';
	import DraftConflicts from './DraftConflicts.svelte';

	/**
	 * @typedef {Object} Props
	 * @property {any} id
	 * @property {import('#lib/y/openArticleDoc.js').ArticleDoc} article
	 */

	/** @type {Props} */
	let { id, article } = $props();

	// Don't mount TreeView on small screens. (80rem = Tailwind's xl)
	const isWideScreen = new MediaQuery('min-width: 80rem');

	/** @type {Record<string, string>} */
	const draftErrorMessages = {
		unavailable: "Drafts can't be saved on this device (is this a private window?).",
		quota: 'This device is out of storage for drafts.',
		corrupt: "Part of your draft couldn't be read. What could be read is shown. Draft is kept.",
		newer: 'Your draft was saved by a newer version of the editor. Reload the page.',
		blocked: 'Another tab of an older version of the editor is open. Close it and reload the page.',
		failed: "Your draft couldn't be saved on this device.",
	};

	// svelte-ignore state_referenced_locally
	const editor = buildEditorFromExtensions(
		articleExtension(editableTheme, EDITOR_IS_EDITABLE, null),
		editorExtension,
		configExtension(ImageExtension, { articleId: id }),
		configExtension(SvelteDecoratorsExtension, { context: getAllContexts() }),
		// The draft and the server's state are loaded before the editor mounts.
		createYCollabConfig(yCollabInput(article.doc, { synced: true, onYStatus: null }))
	);
	setEditor(editor);

	const { collab, yStatus } = getExtensionDependencyFromEditor(editor, YCollabExtension).output;
	const collabStatus = fromSignal(yStatus);

	// svelte-ignore state_referenced_locally
	let draftError = $state(article.draftError);
	// svelte-ignore state_referenced_locally
	const draft = attachDraft(article.draft, collab, (error) => {
		draftError = error;
	});

	// For future reference: These contexts makes it so only one editor can be active at a time.
	const yDocStore = getContext('YDOC');
	// This is for clearing the draft on create & update submit.
	const persistenceStore = getContext('YDOCPERSISTENCE');

	// svelte-ignore state_referenced_locally
	yDocStore.set(article.doc);
	persistenceStore.set(draft);

	onDestroy(() => {
		draft.dispose();
		editor.dispose();
	});

	/** @type {HTMLDivElement} */
	let rootElement;

	let isEditable = $state(editor.isEditable());
	let toolbarHeight = $state(0);

	onMount(() => {
		editor.setRootElement(rootElement);
		editorGlobals.isEditable = editor.isEditable();
		const unregisterEditableListener = editor.registerEditableListener((editable) => {
			isEditable = editable;
			editorGlobals.isEditable = editable;
		});

		return () => {
			unregisterEditableListener();
			editorGlobals.isEditable = false;
			editor.setRootElement(null);
		};
	});

	/** @type {import('#lib/y/conflicts.js').Conflicts | null} */
	let conflicts = $state.raw(null);
	let isBehind = $state(false);

	/**
	 * @param {string} update
	 * @returns {Promise<'merged' | 'conflicts' | 'reload'>}
	 */
	const mergeNewerSave = async (update) => {
		const merged = await article.mergeNewerSave(editor, update, draft.baseAt());

		if (!merged) {
			return 'reload';
		}

		conflicts = merged.conflicts;
		isBehind = Boolean(merged.conflicts);

		return merged.conflicts ? 'conflicts' : 'merged';
	};

	$effect(() => {
		getContext('COMPOSER').set({ getEditor: () => editor, mergeNewerSave });
		editorGlobals.articleId = id;
	});

	onMount(() => {
		// Timeout is because comparing large articles takes a while.
		const timer = setTimeout(() => {
			try {
				conflicts = article.readConflicts(editor);
			} catch (err) {
				console.error(err);
			}
		});

		return () => clearTimeout(timer);
	});

	// This reloads pages when we leave editor.
	onMount(() => {
		return () => {
			window.location.reload();
		};
	});
</script>

{#if collabStatus.current.kind === 'readonly'}
	<div class="editor-border bg-red-300! p-2 font-bold dark:text-black">
		This article can't be edited with this version of the editor ({collabStatus.current.cause
			.code}). Reload the page, or reset the draft cache below.
	</div>
{/if}

{#if draftError}
	<div class="editor-border bg-yellow-300/75! p-2 dark:text-black" role="alert">
		<strong>{draftErrorMessages[draftError.code] ?? draftErrorMessages.failed}</strong>
		Until then, your edits are only kept when you submit the article.
	</div>
{/if}

{#if article.hasLegacyDraft}
	<div class="editor-border bg-yellow-300/75! p-2 dark:text-black" role="alert">
		<strong>Your draft from an older version of the editor can't be loaded anymore.</strong>
		It is kept, and you can delete it from your user page.
	</div>
{/if}

{#if conflicts}
	{#key conflicts}
		<DraftConflicts {editor} {conflicts} {isBehind} />
	{/key}
{/if}

<div class="relative flex min-h-96 gap-4">
	<div class="min-w-0 flex-1">
		{#if isWideScreen.current}
			<div class="editor-border sticky top-0 z-40 w-full" bind:offsetHeight={toolbarHeight}>
				<div class="flex flex-wrap items-center gap-2 px-2">
					<Toolbar />
				</div>
			</div>
		{/if}

		<div
			class="overflow-clip"
			style:--table-sticky-top="{isWideScreen.current ? toolbarHeight : 0}px"
		>
			<article class="editor-border box flex min-h-96 grow flex-col">
				<div class="prose dark:prose-invert relative flex max-w-[unset] grow">
					<div
						bind:this={rootElement}
						class="editor-shell m-0 min-w-0 grow overflow-clip border-0 p-4 outline-0 [--table-background:white]"
						contenteditable={isEditable}
						role="textbox"
						spellcheck="true"
						aria-readonly={isEditable ? undefined : true}
					></div>
				</div>
			</article>
		</div>

		{#if !isWideScreen.current}
			<div class="editor-border sticky bottom-0 z-40 w-full">
				<div class="flex flex-wrap items-center gap-2 px-2 text-sm">
					<MobileToolbar />
				</div>
			</div>
		{/if}

		<div class="editor-border sticky bottom-0 hidden w-full border-t-0 p-2 xl:block">
			<Footer />
		</div>
	</div>

	{#if isWideScreen.current}
		<div
			class="editor-border sticky top-0 flex h-fit max-h-screen w-96 min-w-96 shrink-0 flex-col self-start"
		>
			<TreeviewWrapper />
		</div>
	{/if}
</div>

<EditorModal />
