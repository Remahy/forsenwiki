import { diffArrays } from 'diff';

import { INLINE_WRAPPERS } from '#lib/lexical/diff/helpers.js';
import { signature } from '#lib/lexical/signature.js';

/**
 * @typedef {import('#lib/lexical/signature.js').SerializedNode} SerializedNode
 * @typedef {SerializedNode[]} Piece A sentence, a line, or a nested block.
 * @typedef {'base' | 'yours' | 'theirs' | 'merged'} Version
 * @typedef {Record<Version, Piece[]> & { key: string, isConflict: boolean }} Chunk
 */

/** @type {Version[]} */
const VERSIONS = ['base', 'yours', 'theirs', 'merged'];

/** @type {Exclude<Version, 'base'>[]} */
const SIDES = ['yours', 'theirs', 'merged'];

/**
 * @template T
 * @param {(version: Version) => T} createValue
 * @returns {Record<Version, T>}
 */
const createPerVersion = (createValue) =>
	/** @type {Record<Version, T>} */ (
		Object.fromEntries(VERSIONS.map((version) => [version, createValue(version)]))
	);

const SENTENCE_END = /[.!?…]+["”’)\]]*\s+/g;

/**
 * @param {SerializedNode} node
 */
const isSplittableText = (node) => {
	const { text, mode } = /** @type {{ text?: unknown, mode?: string }} */ (node);

	return node.type === 'text' && typeof text === 'string' && (mode ?? 'normal') === 'normal';
};

/**
 * @param {SerializedNode} node
 */
const isInline = (node) => !node.children || INLINE_WRAPPERS.has(node.type);

/**
 * @param {SerializedNode} block
 * @returns {Piece[]}
 */
export const getPieces = (block) => {
	/** @type {Piece[]} */
	const pieces = [];
	/** @type {Piece} */
	let piece = [];

	const endPiece = () => {
		if (piece.length) {
			pieces.push(piece);
			piece = [];
		}
	};

	for (const child of block.children ?? []) {
		if (child.type === 'linebreak') {
			piece.push(child);
			endPiece();
		} else if (isSplittableText(child)) {
			const { text } = /** @type {{ text: string }} */ (/** @type {unknown} */ (child));
			let from = 0;

			for (const match of text.matchAll(SENTENCE_END)) {
				const to = match.index + match[0].length;

				piece.push(/** @type {SerializedNode} */ ({ ...child, text: text.slice(from, to) }));
				endPiece();
				from = to;
			}

			if (from < text.length) {
				piece.push(/** @type {SerializedNode} */ ({ ...child, text: text.slice(from) }));
			}
		} else if (isInline(child)) {
			piece.push(child);
		} else {
			endPiece();
			pieces.push([child]);
		}
	}

	endPiece();

	return pieces;
};

/**
 * @param {Piece[]} pieces
 */
export const getContentPieces = (pieces) =>
	pieces.map((piece) => piece.map(signature).join('\n')).join('\n\n');

/**
 * Both sides changed it differently, or the merge made it into neither of them.
 * @param {unknown} base
 * @param {unknown} yours
 * @param {unknown} theirs
 * @param {unknown} merged
 */
export const isConflict = (base, yours, theirs, merged) =>
	(yours !== base && theirs !== base && yours !== theirs) ||
	(merged !== yours && merged !== theirs);

/**
 * @param {string[]} base
 * @param {string[]} side
 * @returns {Map<number, number>}
 */
const getKeptIndexes = (base, side) => {
	/** @type {Map<number, number>} */
	const indexes = new Map();
	let from = 0;
	let to = 0;

	for (const part of diffArrays(base, side)) {
		const count = part.count ?? part.value.length;

		if (part.added) {
			to += count;
		} else if (part.removed) {
			from += count;
		} else {
			for (let index = 0; index < count; index++) {
				indexes.set(from++, to++);
			}
		}
	}

	return indexes;
};

/**
 * @param {Record<Version, Piece[]>} versions
 * @returns {Chunk[]}
 */
const getChunks = (versions) => {
	const keys = createPerVersion((version) =>
		versions[version].map((piece) => getContentPieces([piece]))
	);
	const indexes = SIDES.map((side) => getKeptIndexes(keys.base, keys[side]));
	const sharedIndexes = keys.base.flatMap((_key, index) =>
		indexes.every((side) => side.has(index)) ? [index] : []
	);

	/** @type {Array<Record<Version, number>>} */
	const marks = [
		{ base: -1, yours: -1, theirs: -1, merged: -1 },
		...sharedIndexes.map((index) => ({
			base: index,
			yours: /** @type {number} */ (indexes[0].get(index)),
			theirs: /** @type {number} */ (indexes[1].get(index)),
			merged: /** @type {number} */ (indexes[2].get(index)),
		})),
		createPerVersion((version) => versions[version].length),
	];

	/** @type {Chunk[]} */
	const chunks = [];

	/**
	 * @param {Record<Version, number>} from Exclusive.
	 * @param {Record<Version, number>} to Exclusive.
	 */
	const addChunk = (from, to) => {
		const spans = createPerVersion((version) =>
			versions[version].slice(from[version] + 1, to[version])
		);

		if (VERSIONS.every((version) => !spans[version].length)) {
			return;
		}

		const [base, yours, theirs, merged] = VERSIONS.map((version) =>
			getContentPieces(spans[version])
		);

		chunks.push({
			...spans,
			key: `${from.base + 1}-${to.base}`,
			isConflict: isConflict(base, yours, theirs, merged),
		});
	};

	for (let index = 1; index < marks.length; index++) {
		addChunk(marks[index - 1], marks[index]);

		if (index < marks.length - 1) {
			const mark = marks[index];
			addChunk(
				createPerVersion((version) => mark[version] - 1),
				createPerVersion((version) => mark[version] + 1)
			);
		}
	}

	return chunks;
};

/**
 * @param {SerializedNode} block
 */
const getProps = (block) => signature({ ...block, children: undefined });

/**
 * @param {Record<Version, SerializedNode | null>} blocks
 * @returns {Chunk[] | null} Null when the blocks are compared whole.
 */
export const splitBlocks = (blocks) => {
	const versionBlocks = VERSIONS.map((version) => blocks[version]);

	if (versionBlocks.some((block) => !block?.children)) {
		return null;
	}

	const existingBlocks = /** @type {SerializedNode[]} */ (versionBlocks);
	const [base, yours, theirs, merged] = existingBlocks.map(getProps);

	if (new Set(existingBlocks.map((block) => block.type)).size > 1) {
		return null;
	}

	if (isConflict(base, yours, theirs, merged)) {
		return null;
	}

	return getChunks(
		createPerVersion((version) => getPieces(existingBlocks[VERSIONS.indexOf(version)]))
	);
};

/**
 * @param {Chunk[]} chunks
 * @param {string} chunkKey
 * @param {Exclude<Version, 'base' | 'merged'>} side
 */
export const createChildren = (chunks, chunkKey, side) =>
	chunks.flatMap((chunk) => (chunk.key === chunkKey ? chunk[side] : chunk.merged)).flat();
