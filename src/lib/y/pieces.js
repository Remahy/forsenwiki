import { diffArrays } from 'diff';

import { INLINE_WRAPPERS } from '$lib/lexical/diff/helpers';
import { signature } from '$lib/lexical/signature';

/**
 * @typedef {import('$lib/lexical/signature').SerializedNode} SerializedNode
 * @typedef {SerializedNode[]} Piece A sentence, a line, or a nested block.
 * @typedef {'base' | 'yours' | 'theirs' | 'merged'} Version
 * @typedef {Record<Version, Piece[]> & { key: string, conflict: boolean }} Chunk
 * Pieces between those all versions have alike. `key` is where it is in the base.
 */

/** @type {Version[]} */
const VERSIONS = ['base', 'yours', 'theirs', 'merged'];

/** @type {Exclude<Version, 'base'>[]} */
const SIDES = ['yours', 'theirs', 'merged'];

/**
 * @template T
 * @param {(version: Version) => T} make
 * @returns {Record<Version, T>}
 */
const perVersion = (make) =>
	/** @type {Record<Version, T>} */ (
		Object.fromEntries(VERSIONS.map((version) => [version, make(version)]))
	);

// After the end of a sentence, its closing quotes or brackets, and the spaces after it.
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
export const piecesOf = (block) => {
	/** @type {Piece[]} */
	const pieces = [];
	/** @type {Piece} */
	let piece = [];

	const end = () => {
		if (piece.length) {
			pieces.push(piece);
			piece = [];
		}
	};

	for (const child of block.children ?? []) {
		if (child.type === 'linebreak') {
			piece.push(child);
			end();
		} else if (isSplittableText(child)) {
			const { text } = /** @type {{ text: string }} */ (/** @type {unknown} */ (child));
			let from = 0;

			for (const match of text.matchAll(SENTENCE_END)) {
				const to = match.index + match[0].length;

				piece.push(/** @type {SerializedNode} */ ({ ...child, text: text.slice(from, to) }));
				end();
				from = to;
			}

			if (from < text.length) {
				piece.push(/** @type {SerializedNode} */ ({ ...child, text: text.slice(from) }));
			}
		} else if (isInline(child)) {
			piece.push(child);
		} else {
			end();
			pieces.push([child]);
		}
	}

	end();

	return pieces;
};

/**
 * @param {Piece[]} pieces
 */
const of = (pieces) => pieces.map((piece) => piece.map(signature).join('\n')).join('\n\n');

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
 * @returns {Map<number, number>} The index in the side of each piece of the base it kept.
 */
const kept = (base, side) => {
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
const chunksOf = (versions) => {
	const keys = perVersion((version) => versions[version].map((piece) => of([piece])));
	const indexes = SIDES.map((side) => kept(keys.base, keys[side]));
	const shared = keys.base.flatMap((_key, index) =>
		indexes.every((side) => side.has(index)) ? [index] : []
	);

	/** @type {Array<Record<Version, number>>} */
	const marks = [
		{ base: -1, yours: -1, theirs: -1, merged: -1 },
		...shared.map((index) => ({
			base: index,
			yours: /** @type {number} */ (indexes[0].get(index)),
			theirs: /** @type {number} */ (indexes[1].get(index)),
			merged: /** @type {number} */ (indexes[2].get(index)),
		})),
		perVersion((version) => versions[version].length),
	];

	/** @type {Chunk[]} */
	const chunks = [];

	/**
	 * @param {Record<Version, number>} from Exclusive.
	 * @param {Record<Version, number>} to Exclusive.
	 */
	const add = (from, to) => {
		const spans = perVersion((version) => versions[version].slice(from[version] + 1, to[version]));

		if (VERSIONS.every((version) => !spans[version].length)) {
			return;
		}

		const [base, yours, theirs, merged] = VERSIONS.map((version) => of(spans[version]));

		chunks.push({
			...spans,
			key: `${from.base + 1}-${to.base}`,
			conflict: isConflict(base, yours, theirs, merged),
		});
	};

	for (let index = 1; index < marks.length; index++) {
		add(marks[index - 1], marks[index]);

		if (index < marks.length - 1) {
			const at = marks[index];
			add(
				perVersion((version) => at[version] - 1),
				perVersion((version) => at[version] + 1)
			);
		}
	}

	return chunks;
};

/**
 * @param {SerializedNode} block
 */
const propsOf = (block) => signature({ ...block, children: undefined });

/**
 * @param {Record<Version, SerializedNode | null>} blocks
 * @returns {Chunk[] | null} Null when the blocks are compared whole: one of them is gone, isn't an
 *   element, or they differ in more than their content.
 */
export const splitBlocks = (blocks) => {
	const all = VERSIONS.map((version) => blocks[version]);

	if (all.some((block) => !block?.children)) {
		return null;
	}

	const present = /** @type {SerializedNode[]} */ (all);
	const [base, yours, theirs, merged] = present.map(propsOf);

	if (new Set(present.map((block) => block.type)).size > 1) {
		return null;
	}

	if (isConflict(base, yours, theirs, merged)) {
		return null;
	}

	return chunksOf(perVersion((version) => piecesOf(present[VERSIONS.indexOf(version)])));
};

/**
 * The children of the merged block with one chunk swapped for a side's.
 * @param {Chunk[]} chunks
 * @param {string} key
 * @param {Exclude<Version, 'base' | 'merged'>} side
 */
export const childrenWith = (chunks, key, side) =>
	chunks.flatMap((chunk) => (chunk.key === key ? chunk[side] : chunk.merged)).flat();

/**
 * @param {Piece[]} pieces
 */
export const getContentPieces = of;
