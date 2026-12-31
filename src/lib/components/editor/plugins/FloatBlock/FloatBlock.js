import { $applyNodeReplacement, ElementNode } from 'lexical';
import { $dfs } from '@lexical/utils';
import { $isTableNode } from '@lexical/table';
import {
	FLOATBLOCK_MIN_HEIGHT,
	FLOATBLOCK_MIN_WIDTH,
	FLOATBLOCK_SCROLL_MARGIN,
	floatValues,
} from '#lib/constants/floatBlock.js';
import { decoratorFormatToMarginStyle } from '../VideoEmbed/DecoratorBlockNode';

const startValues = ['left', 'inline-start'];
const endValues = ['right', 'inline-end'];

/**
 * @param {any} number
 * @param {number} min
 */
const setNumberOrUndefined = (number, min) => {
	const value =
		typeof number !== 'number'
			? Number.isNaN(Number(number))
				? undefined
				: Number(number)
			: number;

	return typeof value === 'number' ? Math.max(min, value) : undefined;
};

/**
 * @param {number | string} size
 */
const toSize = (size) => (typeof size === 'number' ? `${size}px` : size);

/**
 * @param {string} size
 */
const withScrollMargin = (size) => `calc(${size} + ${FLOATBLOCK_SCROLL_MARGIN}px)`;

/**
 * @typedef {import('lexical').NodeKey} NodeKey
 * @typedef {import('lexical').SerializedElementNode} SerializedElementNode
 * @typedef {import('lexical').EditorConfig} EditorConfig
 *
 * @typedef {('none' | 'left' | 'right' | 'inline-start' | 'inline-end' | 'clear' | undefined)} FloatValue
 * @typedef {SerializedElementNode & { float: FloatValue, width?: number, height?: number, hasBorder?: boolean, type: string }} SerializedFloatBlockNode
 */

/**
 * @typedef {{ float?: FloatValue, width?: number, height?: number, hasBorder?: boolean }} FloatBlockNodePayload
 */

export class FloatBlockNode extends ElementNode {
	/** @type {FloatValue} */
	__float = undefined;

	/** @type {number | undefined} */
	__width = undefined;

	/** @type {number | undefined} */
	__height = undefined;

	/** @type {boolean | undefined} */
	__hasBorder = undefined;

	/**
	 * @param {FloatValue} [float]
	 * @param {number} [width]
	 * @param {number} [height]
	 * @param {boolean} [hasBorder]
	 * @param {NodeKey} [key]
	 */
	constructor(float = 'none', width, height, hasBorder, key) {
		super(key);

		this.__float = float;
		this.__width = width;
		this.__height = height;
		this.__hasBorder = hasBorder;
	}

	$config() {
		return this.config('float-block', { extends: ElementNode, children: 'block' });
	}

	/** @param {this} prevNode */
	afterCloneFrom(prevNode) {
		super.afterCloneFrom(prevNode);

		this.__float = prevNode.__float;
		this.__width = prevNode.__width;
		this.__height = prevNode.__height;
		this.__hasBorder = prevNode.__hasBorder;
	}

	/** @param {import('lexical').LexicalUpdateJSON<SerializedFloatBlockNode>} serializedNode */
	updateFromJSON(serializedNode) {
		const self = super.updateFromJSON(serializedNode).getWritable();

		// Raw values like the constructor, the setters would clamp and coerce them.
		self.__float = serializedNode.float ?? 'none';
		self.__width = serializedNode.width;
		self.__height = serializedNode.height;
		self.__hasBorder = serializedNode.hasBorder;

		return self;
	}

	/**
	 * @returns {SerializedFloatBlockNode}
	 */
	exportJSON() {
		return {
			...super.exportJSON(),
			float: this.getFloat(),
			width: this.getWidth(),
			height: this.getHeight(),
			hasBorder: this.getHasBorder(),
		};
	}

	/**
	 * @param {FloatValue} float
	 */
	setFloat(float) {
		const self = this.getWritable();

		// Whether a table can scroll depends on it.
		for (const { node } of $dfs(this)) {
			if ($isTableNode(node)) {
				node.markDirty();
			}
		}

		if (!float || !floatValues.includes(float)) {
			self.__float = 'none';
			return this;
		}

		self.__float = float;

		return this;
	}

	getFloat() {
		const self = this.getLatest();
		const float = self.__float;

		if (!float || !floatValues.includes(float)) {
			return 'none';
		}

		return float;
	}

	/**
	 * @param {number | undefined} width
	 */
	setWidth(width) {
		const self = this.getWritable();
		self.__width = width != null ? setNumberOrUndefined(width, FLOATBLOCK_MIN_WIDTH) : undefined;

		return this;
	}

	getWidth() {
		const self = this.getLatest();
		const value = self.__width;
		return value;
	}

	/**
	 * @param {number | undefined} height
	 */
	setHeight(height) {
		const self = this.getWritable();
		self.__height =
			height != null ? setNumberOrUndefined(height, FLOATBLOCK_MIN_HEIGHT) : undefined;

		return this;
	}

	getHeight() {
		const self = this.getLatest();
		const value = self.__height;
		return value;
	}

	/**
	 * @param {boolean} [bool]
	 */
	setHasBorder(bool) {
		const self = this.getWritable();
		self.__hasBorder = Boolean(bool);

		return this;
	}

	getHasBorder() {
		const self = this.getLatest();
		const value = self.__hasBorder;
		return value;
	}

	/**
	 * @param {EditorConfig} config
	 */
	createDOM(config) {
		const div = document.createElement('div');

		this.updateDOM(null, div, config);

		return div;
	}

	// We don't need to define exportDOM method ourselves here, since Lexical calls createDOM in the super's exportDOM.

	/**
	 * @param {FloatBlockNode | null} _
	 * @param {HTMLDivElement} dom
	 * @param {EditorConfig?} config
	 */
	updateDOM(_, dom, config) {
		const float = this.getFloat();
		const format = this.getFormatType();

		if (float === 'none') {
			dom.setAttribute('style', decoratorFormatToMarginStyle(format));
		}

		dom.style.float = float || 'none';

		if (startValues.includes(float)) {
			dom.style.removeProperty('margin-inline-start');
			dom.style.marginInlineEnd = '16px';
		} else if (endValues.includes(float)) {
			dom.style.removeProperty('margin-inline-end');
			dom.style.marginInlineStart = '16px';
		} else {
			dom.style.removeProperty('margin-inline');
			dom.style.removeProperty('margin-inline-start');
			dom.style.removeProperty('margin-inline-end');
		}

		const {
			floatBoxShadow,
			floatBoxShadowEditable = null,
			floatResponsive = null,
		} = config?.theme || {};
		const hasBorder = this.getHasBorder();
		let boxShadow = '';

		if (float === 'clear' ? hasBorder && this.getTextContentSize() : hasBorder) {
			boxShadow = floatBoxShadow;
		}

		if (floatBoxShadowEditable) {
			boxShadow = boxShadow ? `${boxShadow}, ${floatBoxShadowEditable}` : floatBoxShadowEditable;
		}

		dom.style.boxShadow = boxShadow;

		if (floatResponsive) {
			dom.classList.add(...floatResponsive.split(' '));
		}

		if (float === 'clear') {
			dom.style.clear = 'both';
			dom.style.float = 'none';
			dom.style.removeProperty('min-width');
			dom.style.removeProperty('min-height');
		} else {
			dom.style.minWidth = `${FLOATBLOCK_MIN_WIDTH}px`;
			dom.style.minHeight = `${FLOATBLOCK_MIN_HEIGHT}px`;
		}

		// A block with a size grows a little before it scrolls, so content that barely doesn't fit gets no scrollbar.
		const width = this.getWidth();
		const hasWidth = width != null;

		if (hasWidth) {
			const size = toSize(width);

			dom.style.width = 'min-content';
			dom.style.minWidth = size;
			dom.style.maxWidth = withScrollMargin(size);
		} else {
			dom.style.removeProperty('width');
			dom.style.removeProperty('max-width');
		}

		const height = this.getHeight();
		const hasHeight = height != null;

		if (hasHeight) {
			const size = toSize(height);

			dom.style.minHeight = size;
			dom.style.maxHeight = withScrollMargin(size);
		} else {
			dom.style.removeProperty('max-height');
		}

		dom.style.overflowX = hasWidth || hasHeight ? 'auto' : 'hidden';
		dom.style.overflowY = hasHeight ? 'auto' : 'hidden';
		dom.classList.toggle('table-float-scroll', hasHeight);

		return false;
	}

	canBeEmpty() {
		return false;
	}

	isShadowRoot() {
		return true;
	}
}

/** @param {FloatBlockNodePayload & { key?: NodeKey }} [payload] */
export function $createFloatBlockNode(payload) {
	const { float, width, height, hasBorder, key } = payload || {};
	return $applyNodeReplacement(new FloatBlockNode(float, width, height, hasBorder, key));
}

/**
 * @param {any} node
 * @returns {node is FloatBlockNode}
 */
export function $isFloatBlockNode(node) {
	return node instanceof FloatBlockNode;
}
