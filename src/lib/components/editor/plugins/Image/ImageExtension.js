// Based on umaranis' svelte-lexical
import './EditorImage.css';

import {
	$createParagraphNode,
	$getNodeByKey,
	$getNodeFromDOMNode,
	$getSelection,
	$insertNodes,
	$isNodeSelection,
	$isRangeSelection,
	$isRootOrShadowRoot,
	COMMAND_PRIORITY_EDITOR,
	COMMAND_PRIORITY_HIGH,
	createCommand,
	PASTE_COMMAND,
} from 'lexical';
import { defineExtension } from '@lexical/extension';
import { DRAG_DROP_PASTE } from '@lexical/rich-text';
import {
	$insertNodeToNearestRoot,
	$wrapNodeInElement,
	mergeRegister,
	objectKlassEquals,
} from '@lexical/utils';

import { modal } from '#lib/stores/modal.js';
import { IMAGE_MIN_HEIGHT, IMAGE_MIN_WIDTH } from '#lib/constants/image.js';
import { saveContent } from '#lib/utils/indexedDb/content.js';
import { getPageLimits } from '#lib/s3/pageLimits.js';
import { $isGalleryNode } from '#lib/lexical/custom.js';

import EditImageModal from '../../toolbar/Image/EditImageModal.svelte';
import { handleNewImage } from '../../utils/handleNewImage';
import { restoreEditorFocus } from '../../utils/focusEditor';
import { migrateWSRVImageUsingElement } from '../../migrations/migrateWSRVImages';
import { $createImageNode, $isImageNode, ImageNode } from './Image';

/**
 * @typedef {import('./Image').ImagePayload} ImagePayload
 * @typedef {Readonly<ImagePayload>} InsertImagePayload
 * @typedef {{ articleId: string }} ImageConfig
 */

/** @type {import('lexical').LexicalCommand<InsertImagePayload>} */
export const INSERT_IMAGE_COMMAND = createCommand();

/**
 * @param {string} articleId
 * @param {File} file
 * @returns {Promise<string>} src for the image node
 */
const saveImage = async (articleId, file) => {
	const imageData = await handleNewImage(file);

	if (imageData.file) {
		await saveContent(articleId, imageData.hash, imageData.file);
	}

	return imageData.hash;
};

/**
 * @param {LexicalEditor} editor
 * @param {string} articleId
 * @param {HTMLElement} element
 */
const saveImageAsBlob = async (editor, articleId, element) => {
	try {
		const img = editor.read(() => {
			const node = $getNodeFromDOMNode(element);

			if ($isImageNode(node)) {
				return node;
			}
			return null;
		});

		const src = img?.getSrc();

		if (!img || !src) {
			return;
		}

		// Fetch the image as a Blob
		const response = await fetch(src, {});
		const lastModified = new Date(response.headers.get('Last-Modified') || Date.now()).getTime();
		const etag = response.headers.get('Etag');
		const contentType = response.headers.get('Content-Type') || '';

		let name = src.split('/').pop()?.split('?')?.shift() || etag || 'pasted-image';

		if (name.length > 80) {
			name = name.substring(0, 80);
		}

		const blob = await response.blob();

		const file = new File([blob], name, {
			lastModified,
			type: contentType,
		});

		const hash = await saveImage(articleId, file);

		editor.update(
			() => {
				const node = $getNodeFromDOMNode(element);

				if ($isImageNode(node)) {
					node.setSrc(hash);
				}
			},
			{ tag: 'history-merge' }
		);
	} catch (err) {
		console.error('Error turning image into blob', err);
		editor.update(
			() => {
				const node = $getNodeFromDOMNode(element);

				if ($isImageNode(node)) {
					node.remove();
				}
			},
			{ tag: 'history-merge' }
		);
	}
};

/** @param {ImageNode} node */
const $insertImageNode = (node) => {
	const selection = $getSelection();

	if ($isNodeSelection(selection)) {
		const [selectedNode] = selection.getNodes();
		if ($isGalleryNode(selectedNode)) {
			selectedNode.append(node);
			return;
		}
	}

	if ($isRangeSelection(selection)) {
		$insertNodes([node]);
	} else {
		$insertNodeToNearestRoot(node);
	}

	if ($isRootOrShadowRoot(node.getParent())) {
		$wrapNodeInElement(node, $createParagraphNode).selectEnd();
	}
};

/** @param {File[]} files */
const getImageFiles = (files) => {
	const limits = getPageLimits();

	return files.filter(({ type }) =>
		limits ? limits.image.types.includes(type) : type.startsWith('image/')
	);
};

/**
 * "Copy image" in a browser puts an <img> in text/html next to the image file, and importing that
 * <img> means fetching its src again, which CORS often blocks. Word and others also add a rendered
 * image when copying text, so the file only wins when the HTML holds no text.
 * @param {import('lexical').PasteCommandType} event
 */
const getPastedImageFiles = (event) => {
	if (!objectKlassEquals(event, ClipboardEvent)) {
		return [];
	}

	const data = /** @type {ClipboardEvent} */ (event).clipboardData;
	if (!data || data.types.includes('application/x-lexical-editor')) {
		return [];
	}

	const files = getImageFiles(Array.from(data.files));
	if (!files.length) {
		return [];
	}

	const html = data.getData('text/html');
	if (html && new DOMParser().parseFromString(html, 'text/html').body.textContent?.trim()) {
		return [];
	}

	return files;
};

/**
 * @param {LexicalEditor} editor
 * @param {string} articleId
 * @param {File[]} files
 */
const insertImageFiles = async (editor, articleId, files) => {
	const results = await Promise.allSettled(files.map((file) => saveImage(articleId, file)));

	/** @type {string[]} */
	const hashes = [];
	for (const result of results) {
		if (result.status === 'fulfilled') {
			hashes.push(result.value);
		} else {
			console.error('Error inserting image file', result.reason);
		}
	}

	if (!hashes.length) {
		return;
	}

	editor.update(() => {
		for (const hash of hashes) {
			$insertImageNode($createImageNode({ src: hash }));
		}
	});
};

/**
 * @param {LexicalEditor} editor
 * @param {ImagePayload} payload
 */
const openInsertImageModal = (editor, payload) => {
	const placeholderNode = $createImageNode(payload);

	const { width: placeholderNodeWidth, height: placeholderNodeHeight } =
		placeholderNode.getWidthAndHeight();

	modal.set({
		isOpen: true,
		component: EditImageModal,
		isWide: true,
		src: placeholderNode.getSrc(),
		altText: placeholderNode.getAltText(),
		width: placeholderNodeWidth,
		height: placeholderNodeHeight,
		onClose: () => restoreEditorFocus(editor),
		/** @param {ImagePayload} data */
		onSubmit: (data) => {
			editor.update(() => {
				const node = $createImageNode(payload);

				const { width, height, altText, src } = data;

				if (typeof width === 'number') {
					node.setWidthAndHeight({
						width: width > IMAGE_MIN_WIDTH ? width : 'inherit',
						height: node.getWidthAndHeight().height,
					});
				}

				if (typeof height === 'number') {
					node.setWidthAndHeight({
						width: node.getWidthAndHeight().width,
						height: height > IMAGE_MIN_HEIGHT ? height : 'inherit',
					});
				}

				if (altText?.length) {
					node.setAltText(altText);
				}

				if (src) {
					node.setSrc(src);
				}

				$insertImageNode(node);
			});
		},
	});
};

export const ImageExtension = defineExtension({
	name: 'article/image',
	config: /** @type {ImageConfig} */ ({ articleId: '' }),
	register: (editor, { articleId }) =>
		mergeRegister(
			editor.registerMutationListener(ImageNode, (mutatedNodes) => {
				const mutatedImages = editor.read(() => {
					/** @type {Array<Promise<void>>} */
					const promises = [];

					for (const [key, mutation] of mutatedNodes) {
						if (mutation === 'destroyed') {
							continue;
						}

						const node = /** @type {ImageNode | null} */ ($getNodeByKey(key));
						if (!node) {
							console.warn('Could not find mutated image node by key', key, 'that was', mutation);
							continue;
						}

						const src = node.getSrc();

						if (!src) {
							console.warn('ImageExtension: src is undefined');
							continue;
						}

						if (!src.startsWith('https://') && !src.startsWith('data:')) {
							continue;
						}

						const element = /** @type {HTMLImageElement | null} */ (editor.getElementByKey(key));

						if (!element) {
							console.warn(
								'Could not find mutated image node DOM node by key',
								key,
								'that was',
								mutation
							);
							continue;
						}

						if (src?.startsWith('https://wsrv.nl/?url=https%3A%2F%2Fforsen.wiki')) {
							promises.push(migrateWSRVImageUsingElement(editor, element));
							continue;
						}

						// Download image, turn it into a blob.
						promises.push(saveImageAsBlob(editor, articleId, element));
					}

					return promises;
				});

				Promise.allSettled(mutatedImages);
			}),

			editor.registerCommand(
				INSERT_IMAGE_COMMAND,
				(payload) => {
					openInsertImageModal(editor, payload);

					return true;
				},
				COMMAND_PRIORITY_EDITOR
			),

			editor.registerCommand(
				PASTE_COMMAND,
				(event) => {
					const files = getPastedImageFiles(event);
					if (!files.length) {
						return false;
					}

					event.preventDefault();
					insertImageFiles(editor, articleId, files);
					return true;
				},
				COMMAND_PRIORITY_HIGH
			),

			editor.registerCommand(
				DRAG_DROP_PASTE,
				(files) => {
					const imageFiles = getImageFiles(files);
					if (!imageFiles.length) {
						return false;
					}

					insertImageFiles(editor, articleId, imageFiles);
					return true;
				},
				COMMAND_PRIORITY_EDITOR
			)
		),
});
