import { buildEditorFromExtensions } from '@lexical/extension';
import { HeadlessExtension } from '@lexical/headless';
import { $generateHtmlFromNodes } from '@lexical/html';

import { diffExtension } from '$lib/components/editor/config/diff';
import { EDITOR_IS_READONLY } from '$lib/constants/constants';

/**
 * @typedef {import('../signature').SerializedNode} SerializedNode
 */

const SEPARATOR = /** @type {SerializedNode} */ (
	/** @type {unknown} */ ({
		type: 'paragraph',
		version: 1,
		format: '',
		indent: 0,
		direction: null,
		children: [],
	})
);

/**
 * @param {string} html
 */
const topLevelBlocks = (html) => {
	const { body } = new DOMParser().parseFromString(
		`<html><body>${html}</body></html>`,
		'text/html'
	);
	const blocks = [];

	// Not `[...body.children]`: jsdom walks that live collection from its start for every index.
	for (let block = body.firstElementChild; block; block = block.nextElementSibling) {
		blocks.push(block.outerHTML);
	}

	return blocks;
};

/**
 * @param {SerializedNode[]} blocks Marked by a diff view.
 * @param {(html: string) => Promise<string> | string} [transform] Applied to the HTML of all blocks.
 * @returns {Promise<string[]>} The HTML of each block.
 */
export const renderDiffBlocks = async (blocks, transform = (html) => html) => {
	if (!blocks.length) {
		return [];
	}

	// Lexical merges lists that follow each other but these may not be neighbours in the article.
	const children = blocks.flatMap((block, index) =>
		block.type === 'list' && blocks[index - 1]?.type === 'list' ? [SEPARATOR, block] : [block]
	);

	const editor = buildEditorFromExtensions(
		HeadlessExtension,
		diffExtension(null, EDITOR_IS_READONLY, null)
	);

	editor.setEditorState(
		editor.parseEditorState(
			/** @type {any} */ ({
				root: { type: 'root', version: 1, format: '', indent: 0, direction: null, children },
			})
		)
	);

	const html = editor.read(() => $generateHtmlFromNodes(editor, null));

	editor.dispose();

	const rendered = topLevelBlocks(await transform(html));

	if (rendered.length !== children.length) {
		throw new Error('The compared blocks do not render as one element each.');
	}

	return rendered.filter((_html, index) => children[index] !== SEPARATOR);
};
