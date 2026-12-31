import { $applyNodeReplacement, $isRootNode } from 'lexical';
import { $isTableNode } from '@lexical/table';

import { TableNode } from '#lib/lexical/index.js';
import { ARTICLE_WIDTH, TABLE_COLUMN_MAX_WIDTH } from '#lib/constants/table.js';
import { $isFloatBlockNode } from '../../FloatBlock/FloatBlock';

export const TABLE_SCROLL_CLASSES = [
	'overflow-x-auto',
	'[&_.tableCell]:wrap-break-word!',
	'max-lg:[&_.tableCell]:min-w-24',
	'table-scroll-fade',
	'table-sticky-headers',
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

/** @type {Record<string, number>} */
const PX_PER_UNIT = { px: 1, pt: 4 / 3, rem: 16, em: 16, '%': ARTICLE_WIDTH / 100 };

/**
 * @param {string | null} value
 */
const parseWidth = (value) => {
	const match = /^(\d*\.?\d+)(px|pt|rem|em|%)?$/.exec(value?.trim().toLowerCase() ?? '');

	return match
		? Math.min(
				Math.round(parseFloat(match[1]) * PX_PER_UNIT[match[2] ?? 'px']),
				TABLE_COLUMN_MAX_WIDTH
			)
		: 0;
};

/**
 * @param {HTMLElement} element
 */
const getImportedWidth = (element) =>
	parseWidth(element.style.width) || parseWidth(element.getAttribute('width'));

/**
 * @param {HTMLTableElement} table
 */
const getImportedColWidths = (table) => {
	/** @type {NodeListOf<HTMLTableColElement>} */
	const cols = table.querySelectorAll(':scope > colgroup > col');

	if (cols.length) {
		return [...cols].flatMap((col) => new Array(col.span || 1).fill(getImportedWidth(col)));
	}

	// Word puts the widths on the cells instead.
	return [...(table.rows[0]?.cells ?? [])].flatMap((cell) =>
		cell.colSpan > 1 ? new Array(cell.colSpan).fill(0) : [getImportedWidth(cell)]
	);
};

// Lexical's own conversion drops every width unless all of them are in px.
/**
 * @param {HTMLElement} element
 * @returns {import('lexical').DOMConversion | null}
 */
const importTable = (element) => {
	const imported = TableNode.importDOM?.()?.table?.(element);

	if (!imported) {
		return null;
	}

	return {
		priority: 2,
		conversion: (table) => {
			const output = imported.conversion(table);
			const node = output?.node;

			if (!Array.isArray(node) && $isTableNode(node)) {
				const widths = getImportedColWidths(/** @type {HTMLTableElement} */ (table));

				node.setColWidths(widths.some(Boolean) ? widths : undefined);
			}

			return output;
		},
	};
};

export class ATableNode extends TableNode {
	$config() {
		return this.config('a-table', {
			extends: TableNode,
			importDOM: { table: importTable },
		});
	}

	/**
	 * @param {this | null} prevNode
	 * @param {HTMLTableElement} tableElement
	 * @param {EditorConfig} config
	 */
	updateTableElement(prevNode, tableElement, config) {
		super.updateTableElement(prevNode, tableElement, config);

		const colWidths = this.getColWidths() ?? [];
		const isScrollable = $isScrollable(this);

		// Stored as px at the default text size, so columns grow with the reader's text size.
		tableElement.querySelectorAll(':scope > colgroup > col').forEach((element, index) => {
			if (!colWidths[index]) {
				return;
			}

			const col = /** @type {HTMLElement} */ (element);
			col.style.width = toRem(colWidths[index]);

			// Browsers shrink <col> widths to fit. In a floating block that's fine, its tables should fit the block.
			if (isScrollable) {
				col.style.minWidth = toRem(colWidths[index]);
			}
		});

		if (colWidths[0]) {
			tableElement.style.setProperty('--table-first-column', toRem(colWidths[0]));
		} else {
			tableElement.style.removeProperty('--table-first-column');
		}

		// For browsers that ignore the min-width of a <col>.
		const total = colWidths.reduce((sum, width) => sum + (width || 0), 0);

		if (total && isScrollable) {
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
		wrapper3.classList.add('overflow-clip');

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
