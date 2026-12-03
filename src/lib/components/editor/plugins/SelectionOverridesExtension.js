import {
	$createNodeSelection,
	$createParagraphNode,
	$getNearestNodeFromDOMNode,
	$getSelection,
	$isDecoratorNode,
	$isElementNode,
	$isEventFromEmbeddedInput,
	$isNodeSelection,
	$isRangeSelection,
	$isRootOrShadowRoot,
	$setSelection,
	BEFORE_INPUT_COMMAND,
	COMMAND_PRIORITY_HIGH,
	COMMAND_PRIORITY_NORMAL,
	CONTROLLED_TEXT_INSERTION_COMMAND,
	getComposedEventTarget,
	IS_APPLE,
	KEY_ARROW_LEFT_COMMAND,
	KEY_ARROW_RIGHT_COMMAND,
	KEY_DOWN_COMMAND,
	KEY_SPACE_COMMAND,
	mergeRegister,
} from 'lexical';
import { defineExtension } from '@lexical/extension';

import { $isGalleryNode } from '$lib/lexical/custom';
import { offsetIsAtEdges } from '../utils/insertUtils';

/**
 * @param {LexicalEditor} editor
 * @param {boolean} before
 */
const selectionOverride = (editor, before = false) => {
	const siblingFn = before ? 'getPreviousSibling' : 'getNextSibling';
	const selectionFn = before ? 'selectEnd' : 'selectStart';

	const selection = $getSelection();

	if (!selection) {
		return false;
	}

	if ($isNodeSelection(selection)) {
		const nodes = selection.getNodes();
		const node = nodes[0];

		if ($isRootOrShadowRoot(node)) {
			editor.update(() => {
				node[selectionFn]();
			});

			return false;
		} else {
			const sibling = node[siblingFn]();

			if (!sibling) {
				return false;
			}

			editor.update(() => {
				sibling[selectionFn]();
			});

			return false;
		}
	}

	if (!$isRangeSelection(selection) || !selection.isCollapsed()) {
		return false;
	}

	const nodes = selection.getNodes();
	const node = nodes[0];

	if (!offsetIsAtEdges(before, selection.focus.offset, node.getTextContentSize())) {
		return false;
	}

	const sibling = node[siblingFn]();

	if (sibling) {
		editor.update(() => {
			const newSelection = $createNodeSelection();
			newSelection.add(sibling.getKey());
			$setSelection(newSelection);
		});

		return false;
	}

	const parentNode = node.getParent();
	if (!parentNode) {
		return false;
	}

	const parentSibling = parentNode[siblingFn]();
	if (!parentSibling || !$isDecoratorNode(parentSibling)) {
		return false;
	}

	editor.update(() => {
		const newSelection = $createNodeSelection();
		newSelection.add(parentSibling.getKey());
		$setSelection(newSelection);
	});

	return false;
};

// @lexical/rich-text types after a selected block decorator since 0.54.0, but runs first at the same priority, so these
// run before it for what it leaves out: an image in a gallery is a block, so it would type inside the gallery.

/**
 * Reuses an empty block after the gallery like @lexical/rich-text does after a block decorator.
 * @param {import('lexical').NodeSelection} selection
 */
const $selectAfterGallery = (selection) => {
	const nodes = selection.getNodes();
	const gallery = nodes.length === 1 ? nodes[0].getParent() : null;

	if (!$isGalleryNode(gallery)) {
		return false;
	}

	const next = gallery.getNextSibling();

	if ($isElementNode(next) && !next.isInline() && next.isEmpty() && next.canBeEmpty()) {
		next.select();
	} else {
		const paragraph = $createParagraphNode();
		gallery.insertAfter(paragraph);
		paragraph.select();
	}

	return true;
};

/** @param {KeyboardEvent} event */
const isTypedCharacter = (event) =>
	event.key.length === 1 &&
	!event.metaKey &&
	((!event.ctrlKey && (!event.altKey || IS_APPLE)) || event.getModifierState('AltGraph'));

/**
 * Browsers don't send beforeinput without a DOM caret, so this inserts the text itself.
 * @param {LexicalEditor} editor
 * @param {KeyboardEvent} event
 */
const $typeAfterGallery = (editor, event) => {
	const selection = $getSelection();
	const target = getComposedEventTarget(event);

	if (
		!$isNodeSelection(selection) ||
		event.defaultPrevented ||
		!isTypedCharacter(event) ||
		$isEventFromEmbeddedInput(event) ||
		(target instanceof Node && $isDecoratorNode($getNearestNodeFromDOMNode(target))) ||
		!$selectAfterGallery(selection)
	) {
		return false;
	}

	event.preventDefault();
	editor.dispatchCommand(CONTROLLED_TEXT_INSERTION_COMMAND, event.key);

	return true;
};

/** @param {InputEvent} event */
const $typeNextToNodeSelection = (event) => {
	const selection = $getSelection();

	if (!$isNodeSelection(selection) || event.inputType !== 'insertText') {
		return false;
	}

	const nodes = selection.getNodes();

	if (nodes.length !== 1) {
		event.preventDefault();
		return true;
	}

	const [node] = nodes;

	if (node.isInline()) {
		node.selectNext(0, 0);
		return false;
	}

	$selectAfterGallery(selection);

	return false;
};

export const SelectionOverridesExtension = defineExtension({
	name: 'article/selection-overrides',
	register: (editor) =>
		mergeRegister(
			editor.registerCommand(
				BEFORE_INPUT_COMMAND,
				$typeNextToNodeSelection,
				COMMAND_PRIORITY_NORMAL
			),
			editor.registerCommand(
				KEY_DOWN_COMMAND,
				(event) => event.key !== ' ' && $typeAfterGallery(editor, event),
				COMMAND_PRIORITY_NORMAL
			),
			editor.registerCommand(
				KEY_SPACE_COMMAND,
				(event) => $typeAfterGallery(editor, event),
				COMMAND_PRIORITY_NORMAL
			),
			editor.registerCommand(
				KEY_ARROW_RIGHT_COMMAND,
				() => selectionOverride(editor, false),
				COMMAND_PRIORITY_HIGH
			),
			editor.registerCommand(
				KEY_ARROW_LEFT_COMMAND,
				() => selectionOverride(editor, true),
				COMMAND_PRIORITY_HIGH
			)
		),
});
