<script>
	/** @type {import('lexical').LexicalCommand<MouseEvent>} */
	const RIGHT_CLICK_VIDEOEMBED_COMMAND = createCommand('RIGHT_CLICK_VIDEOEMBED_COMMAND');

	import { onMount } from 'svelte';
	import {
		$getSelection as getSelection,
		$isNodeSelection as isNodeSelection,
		$getNodeByKey as getNodeByKey,
		$isRangeSelection as isRangeSelection,
		createCommand,
		COMMAND_PRIORITY_LOW,
		CLICK_COMMAND,
		KEY_DELETE_COMMAND,
		KEY_BACKSPACE_COMMAND,
		KEY_ESCAPE_COMMAND,
		mergeRegister,
	} from 'lexical';

	import { DOMAIN } from '#lib/environment/environment.js';
	import {
		clearSelection,
		createNodeSelectionStore,
	} from '#lib/components/editor/utils/getSelection.js';
	import { VIDEO_MIN_HEIGHT, VIDEO_MIN_WIDTH } from '#lib/constants/video.js';
	import ImageResizer from '../Image/ImageResizer.svelte';
	import { $isGalleryNode as isGalleryNode } from '../Gallery/Gallery';
	import {
		getIframeStyle,
		getURLAndTitle,
		getWidthAndHeight,
		$isVideoEmbedNode as isVideoEmbedNode,
	} from './VideoEmbed';
	import { decoratorFormatToMarginStyle } from './DecoratorBlockNode';

	/**
	 * @typedef {Object} Props
	 * @property {import('./VideoEmbed').VideoEmbedNode} node
	 * @property {string | undefined} src
	 * @property {import('./VideoEmbed').SupportedPlatforms | undefined} platform
	 * @property {import('lexical').NodeKey} nodeKey
	 * @property {'inherit' | number | undefined} height
	 * @property {'inherit' | number | undefined} width
	 * @property {string | undefined} altText
	 * @property {import('#lib/s3/limits.js').MimetypeType | undefined} fileType
	 * @property {boolean} resizable
	 * @property {import('lexical').ElementFormatType} format
	 * @property {import('lexical').LexicalEditor} editor
	 */

	/** @type {Props} */
	let {
		node,
		src,
		platform,
		nodeKey,
		height,
		width,
		altText,
		fileType,
		resizable,
		format,
		editor,
	} = $props();

	/** @type {BaseSelection | null} */
	let selection = $state(null);
	/** @type {HTMLDivElement | null} */
	let embedRef = $state(null);
	/** @type {HTMLDivElement | null} */
	let nodeRef = $state(null);
	let isSelected = $derived(createNodeSelectionStore(editor, nodeKey));
	let isResizing = $state(false);

	let isFocused = $derived($isSelected || isResizing);
	let parsedSrc = $derived(getURLAndTitle(platform, src || '', DOMAIN));
	let url = $derived(parsedSrc.url);
	let title = $derived(altText || parsedSrc.title);
	let thumbnail = $derived(parsedSrc.thumbnail);

	// Used for showing errors for usercontent.
	let error = $state(false);

	let isParentGallery = $derived(editor.read(() => isGalleryNode(node.getParent())));

	/**
	 * @param {MouseEvent} event
	 * @returns {void}
	 */
	const onRightClick = (event) => {
		editor.read(() => {
			const latestSelection = getSelection();
			const domElement = /** @type {HTMLElement} */ (event.target);
			if (
				domElement.tagName === 'VIDEO' &&
				isRangeSelection(latestSelection) &&
				latestSelection.getNodes().length === 1
			) {
				editor.dispatchCommand(RIGHT_CLICK_VIDEOEMBED_COMMAND, event);
			}
		});
	};

	/** @param {KeyboardEvent} payload */
	const onDelete = (payload) => {
		if ($isSelected && isNodeSelection(getSelection())) {
			/** @type {KeyboardEvent} */
			const event = payload;
			event.preventDefault();
			const node = getNodeByKey(nodeKey);
			if (isVideoEmbedNode(node)) {
				node.remove();
				return true;
			}
		}
		return false;
	};

	const onEscape = () => {
		clearSelection(editor);
		isSelected.set(false);
		editor.update(() => node.selectNext());
		return false;
	};

	/** @param {MouseEvent} payload */
	const onClick = (payload) => {
		const event = payload;

		if (isResizing) {
			return true;
		}

		if (event.target === embedRef) {
			if (event.shiftKey) {
				$isSelected = !$isSelected;
			} else {
				clearSelection(editor);
				$isSelected = true;
			}

			return true;
		}

		return false;
	};

	/**
	 * @param {'inherit' | number} nextWidth
	 * @param {'inherit' | number} nextHeight
	 * @param {number} startWidth
	 * @param {number} startHeight
	 */
	const onResizeEnd = (nextWidth, nextHeight, startWidth, startHeight) => {
		// Delay hiding the resize bars for click case
		setTimeout(() => {
			isResizing = false;
		}, 200);

		editor.update(() => {
			const node = getNodeByKey(nodeKey);
			if (isVideoEmbedNode(node)) {
				const { width: currentWidth, height: currentHeight } = node.getWidthAndHeight();

				const sameWidth = startWidth === nextWidth;
				const sameHeight = startHeight === nextHeight;

				node.setWidthAndHeight({
					width: sameWidth ? currentWidth : nextWidth,
					height: sameHeight ? currentHeight : nextHeight,
				});
			}
		});
	};

	const onResizeStart = () => {
		isResizing = true;
	};

	$effect(() => {
		if (nodeRef?.parentElement) {
			nodeRef.parentElement.style = decoratorFormatToMarginStyle(format);
			if (width !== 'inherit' || height !== 'inherit') {
				nodeRef.parentElement.style.width = 'fit-content';
			}
		}
	});

	$effect(() => {
		if (src) {
			error = false;
		}
	});

	onMount(() => {
		let isMounted = true;
		const rootElement = editor.getRootElement();
		const unregister = mergeRegister(
			editor.registerUpdateListener(() => {
				if (!isMounted) {
					return;
				}

				selection = editor.read(() => getSelection());
			}),
			editor.registerCommand(CLICK_COMMAND, onClick, COMMAND_PRIORITY_LOW),
			editor.registerCommand(RIGHT_CLICK_VIDEOEMBED_COMMAND, onClick, COMMAND_PRIORITY_LOW),
			editor.registerCommand(KEY_DELETE_COMMAND, onDelete, COMMAND_PRIORITY_LOW),
			editor.registerCommand(KEY_BACKSPACE_COMMAND, onDelete, COMMAND_PRIORITY_LOW),
			editor.registerCommand(KEY_ESCAPE_COMMAND, onEscape, COMMAND_PRIORITY_LOW)
		);

		rootElement?.addEventListener('contextmenu', onRightClick);

		return () => {
			isMounted = false;
			unregister();
			rootElement?.removeEventListener('contextmenu', onRightClick);
		};
	});
</script>

<div class="editor-image editor-video" bind:this={nodeRef} style={getWidthAndHeight(width, height)}>
	<div
		bind:this={embedRef}
		class="element-placeholder-color relative overflow-hidden text-black"
		class:focused={isFocused}
		style={getWidthAndHeight(width, height)}
	>
		{#if platform === 'usercontent'}
			{#if error}
				<div
					class="pointer-events-none"
					style="{getIframeStyle(width, height, fileType)}width:{width}px;height:{height}px"
				></div>
				<div class="pointer-events-none absolute top-0 flex flex-col gap-2 p-2">
					<p class="text-lg whitespace-break-spaces text-white" style="">
						Something went wrong loading this {fileType || 'content'}.
					</p>
					<p class="whitespace-break-spaces text-white">
						<strong>URL:</strong> <span>{url}</span>
					</p>
				</div>
			{:else}
				{#if thumbnail}
					<img
						src={thumbnail}
						alt=""
						{width}
						{height}
						style={getIframeStyle(width, height, fileType)}
					/>
				{:else}
					<video
						class="pointer-events-none z-10 m-0!"
						{width}
						{height}
						style={getIframeStyle(width, height, fileType)}
						{...{ loading: 'lazy' }}
						{title}
					>
						<source
							src={url}
							onerror={() => {
								error = true;
							}}
						/>
					</video>

					<div class="pointer-events-none absolute top-0 -z-10 flex flex-col gap-2 p-2">
						{#if fileType === 'audio'}
							<p class="text-lg whitespace-break-spaces text-white">This is an audio file.</p>
						{/if}

						<p class="text-white">
							<strong>URL:</strong> <span>{url}</span>
						</p>
					</div>
				{/if}
			{/if}
		{:else}
			{#if thumbnail}
				<img
					class="pointer-events-none"
					src={thumbnail}
					alt=""
					{width}
					{height}
					style={getIframeStyle(width, height, fileType)}
				/>
			{:else}
				<iframe
					class="pointer-events-none"
					srcdoc={!url
						? `<p style="color:#fff;"><strong>No valid URL is provided for this ${platform?.toUpperCase()} embed.</strong></p>`
						: undefined}
					{width}
					{height}
					src={url}
					frameBorder="0"
					loading="lazy"
					allow="autoplay 'none'; clipboard-write; encrypted-media; picture-in-picture"
					allowFullScreen={false}
					{title}
					style={getIframeStyle(width, height, fileType)}
				></iframe>
			{/if}
		{/if}
	</div>

	{#if resizable && isNodeSelection(selection) && isFocused && !isParentGallery}
		<ImageResizer
			{editor}
			imageRef={embedRef}
			{onResizeStart}
			{onResizeEnd}
			minWidth={VIDEO_MIN_WIDTH}
			minHeight={VIDEO_MIN_HEIGHT}
		/>
	{/if}
</div>
