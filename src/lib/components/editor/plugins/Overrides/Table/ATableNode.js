import { $applyNodeReplacement, $isRootNode } from 'lexical';

import { TableNode } from '$lib/lexical/index';
import { $isFloatBlockNode } from '../../FloatBlock/FloatBlock';

export const TABLE_SCROLL_CLASSES = [
	'overflow-x-auto',
	'[&_.tableCell]:wrap-break-word!',
	'max-lg:[&_.tableCell]:min-w-24',
	'table-scroll-fade',
];

/**
 * @typedef {import('lexical').NodeKey} NodeKey
 * @typedef {import('lexical').SerializedElementNode} SerializedElementNode
 * @typedef {import('lexical').EditorConfig} EditorConfig
 */

/**
 * @param {LexicalNode | null} node
 */
const $isFloating = (node) =>
	$isFloatBlockNode(node) && !['none', 'clear'].includes(node.getFloat());

/**
 * @param {TableNode} table
 */
const $isScrollable = (table) => !table.getParents().some($isFloating);

/**
 * @param {TableNode} table
 */
export const $hasScrollWrapper = (table) => {
	const parent = table.getParent();

	return ($isRootNode(parent) || $isFloatBlockNode(parent)) && $isScrollable(table);
};

/**
 * @param {number} px
 */
const toRem = (px) => `${px / 16}rem`;

export class ATableNode extends TableNode {
	$config() {
		return this.config('a-table', { extends: TableNode });
	}

	/**
	 * @param {this | null} prevNode
	 * @param {HTMLTableElement} tableElement
	 * @param {EditorConfig} config
	 */
	updateTableElement(prevNode, tableElement, config) {
		super.updateTableElement(prevNode, tableElement, config);

		const colWidths = this.getColWidths() ?? [];

		// Stored as px at the default text size, so columns grow with the reader's text size.
		tableElement.querySelectorAll(':scope > colgroup > col').forEach((col, index) => {
			if (colWidths[index]) {
				/** @type {HTMLElement} */ (col).style.width = toRem(colWidths[index]);
			}
		});

		// Browsers shrink <col> widths to fit. A floating block can't scroll, so its tables still shrink.
		const total = colWidths.reduce((sum, width) => sum + (width || 0), 0);

		if (total && $isScrollable(this)) {
			tableElement.style.minWidth = toRem(total);
		} else {
			tableElement.style.removeProperty('min-width');
		}
	}

	/**
	 * @param {this} prevNode
	 * @param {HTMLElement} dom
	 * @param {EditorConfig} config
	 */
	updateDOM(prevNode, dom, config) {
		if ((dom.tagName !== 'TABLE') !== $hasScrollWrapper(this)) {
			return true;
		}

		return super.updateDOM(prevNode, dom, config);
	}

	/**
	 * @param {EditorConfig} config
	 * @param {LexicalEditor} editor
	 */
	createDOM(config, editor) {
		const dom = super.createDOM(config, editor);

		// createDOM runs while the editor state is being reconciled, so it can be read directly.
		const hasScrollWrapper = $hasScrollWrapper(this);

		const tcs = [...dom.querySelectorAll('td'), ...dom.querySelectorAll('th')];

		tcs.forEach((tc) => {
			tc.style.width = '';
			tc.style.removeProperty('width');
			tc.style.minWidth = '';
			tc.style.removeProperty('min-width');
		});

		if (!hasScrollWrapper) {
			return dom;
		}

		const wrapper = document.createElement('div');
		wrapper.classList.add(...TABLE_SCROLL_CLASSES);
		const wrapper2 = document.createElement('div');
		wrapper2.classList.add('inline-block', 'min-w-full', 'align-middle');
		const wrapper3 = document.createElement('div');
		wrapper3.classList.add('overflow-hidden');

		wrapper3.append(dom);

		wrapper2.append(wrapper3);
		wrapper.append(wrapper2);

		return wrapper;
	}
}

/**
 * @param {NodeKey} [key]
 */
export function $createATableNode(key) {
	return $applyNodeReplacement(new ATableNode(key));
}

/**
 * @param {any} node
 * @returns {node is ATableNode}
 */
export function $isATableNode(node) {
	return node instanceof ATableNode;
}
