<script>
	/** @type {import('lexical').LexicalCommand<MouseEvent>} */
	const RIGHT_CLICK_IMAGE_COMMAND = createCommand('RIGHT_CLICK_IMAGE_COMMAND');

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
		// KEY_ENTER_COMMAND,
		mergeRegister,
	} from 'lexical';

	import {
		clearSelection,
		createNodeSelectionStore,
	} from '#lib/components/editor/utils/getSelection.js';
	import { IMAGE_MIN_HEIGHT, IMAGE_MIN_WIDTH } from '#lib/constants/image.js';
	import ImageResizer from './ImageResizer.svelte';
	import { IMAGE_OFF, LUCIDE_ICON_LOADER, $isImageNode as isImageNode } from './Image';
	import { loadContent } from '#lib/utils/indexedDb/content.js';
	import { editorGlobals } from '../../editorGlobals.svelte';
	import { $isGalleryNode as isGalleryNode } from '../Gallery/Gallery';

	const id = $derived(editorGlobals.articleId);

	/**
	 * @typedef {Object} Props
	 * @property {import('./Image').ImageNode} node
	 * @property {string} src
	 * @property {string} altText
	 * @property {string} nodeKey
	 * @property {'inherit' | number} width
	 * @property {'inherit' | number} height
	 * @property {boolean} resizable
	 * @property {import('lexical').LexicalEditor} editor
	 */

	/** @type {Props} */
	let { node, src, altText, nodeKey, width, height, resizable, editor } = $props();

	let heightCss = $derived(
		height === 'inherit' ? 'inherit' : Math.max(IMAGE_MIN_HEIGHT, height) + 'px'
	);
	let widthCss = $derived(
		width === 'inherit' ? 'inherit' : Math.max(IMAGE_MIN_WIDTH, width) + 'px'
	);

	/** @type {BaseSelection | null} */
	let selection = $state(null);
	/** @type {HTMLElement | null} */
	let imageRef = $state(null);
	let isSelected = $derived(createNodeSelectionStore(editor, nodeKey));
	let isResizing = $state(false);

	let isFocused = $derived($isSelected || isResizing);

	let isParentGallery = $derived(editor.read(() => isGalleryNode(node.getParent())));

	/**
	 * @type {string | boolean | undefined}
	 */
	let url = $state(false);

	$effect(() => {
		// These just refresh the effect.
		void width;
		void height;

		url = '';

		(async () => {
			try {
				const image = await loadContent(id, src);

				if (image) {
					url = image.url;
				} else {
					url = editor.read(() => node.getRenderedSrc());
				}
			} catch (err) {
				console.error('Failed loading image from IndexedDb', err);
			}
		})();
	});

	/** @param {KeyboardEvent} payload */
	const onDelete = (payload) => {
		if ($isSelected && isNodeSelection(getSelection())) {
			/** @type {KeyboardEvent} */
			const event = payload;
			event.preventDefault();
			const node = getNodeByKey(nodeKey);
			if (isImageNode(node)) {
				node.remove();
				return true;
			}
		}
		return false;
	};

	// const onEnter = () => {
	// 	const latestSelection = getSelection();
	// 	if (
	// 		$isSelected &&
	// 		isNodeSelection(latestSelection) &&
	// 		latestSelection.getNodes().length === 1
	// 	) {
	// 	}
	// 	return false;
	// };

	const onEscape = () => {
		clearSelection(editor);

		if ($isSelected) {
			$isSelected = false;

			const cleanNodeRef = getNodeByKey(nodeKey);

			if (cleanNodeRef) {
				editor.update(() => cleanNodeRef.selectEnd());
				return true;
			}
		}

		return false;
	};

	/** @param {MouseEvent} payload */
	const onClick = (payload) => {
		const event = payload;

		if (isResizing) {
			return true;
		}

		if (event.target instanceof HTMLElement === false) {
			return false;
		}

		if (event.target.parentElement === imageRef) {
			if (event.shiftKey) {
				$isSelected = !$isSelected;
				editor.update(() => node.selectEnd());
			} else {
				clearSelection(editor);
				$isSelected = true;
			}

			return true;
		}

		return false;
	};

	/**
	 * @param {MouseEvent} event
	 * @returns {void}
	 */
	const onRightClick = (event) => {
		editor.read(() => {
			const latestSelection = getSelection();
			const domElement = /** @type {HTMLElement} */ (event.target);
			if (
				domElement.tagName === 'IMG' &&
				isRangeSelection(latestSelection) &&
				latestSelection.getNodes().length === 1
			) {
				editor.dispatchCommand(RIGHT_CLICK_IMAGE_COMMAND, event);
			}
		});
	};

	/**
	 * @param {'inherit' | number} nextWidth
	 * @param {'inherit' | number} nextHeight
	 * @param {'inherit' | number} startWidth
	 * @param {'inherit' | number} startHeight
	 */
	const onResizeEnd = (nextWidth, nextHeight, startWidth, startHeight) => {
		// Delay hiding the resize bars for click case
		setTimeout(() => {
			isResizing = false;
		}, 200);

		editor.update(() => {
			const node = getNodeByKey(nodeKey);
			if (isImageNode(node)) {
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
			editor.registerCommand(RIGHT_CLICK_IMAGE_COMMAND, onClick, COMMAND_PRIORITY_LOW),
			editor.registerCommand(KEY_DELETE_COMMAND, onDelete, COMMAND_PRIORITY_LOW),
			editor.registerCommand(KEY_BACKSPACE_COMMAND, onDelete, COMMAND_PRIORITY_LOW),
			// editor.registerCommand(KEY_ENTER_COMMAND, onEnter, COMMAND_PRIORITY_LOW),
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

<!-- Div wrapper is required to make resizer work properly -->
<div bind:this={imageRef} class="overflow-hidden" class:focused={isFocused}>
	{#if url === false}
		<figure
			style:width={widthCss}
			style:height={heightCss}
			class="element-placeholder-color m-0! flex animate-pulse items-center justify-center p-0"
			title="Loading image..."
		>
			<img
				class="pointer-events-none m-0! animate-spin rounded-full"
				src={LUCIDE_ICON_LOADER}
				alt={altText}
			/>
		</figure>
	{:else if typeof url === 'string'}
		<img
			style:width={widthCss}
			style:height={heightCss}
			class="m-0"
			src={url === '' ? IMAGE_OFF : url}
			alt={altText}
		/>
	{/if}
</div>

{#if resizable && isNodeSelection(selection) && isFocused && !isParentGallery}
	<ImageResizer
		{editor}
		{imageRef}
		{onResizeStart}
		{onResizeEnd}
		minWidth={IMAGE_MIN_WIDTH}
		minHeight={IMAGE_MIN_HEIGHT}
	/>
{/if}
