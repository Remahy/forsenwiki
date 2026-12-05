import { $getBlockById, $getBlockId } from '@lexical/extension';
import { readYState } from '@lexical/y/headless';
import { $getRoot, $isElementNode, $parseSerializedNode } from 'lexical';

import { articleExtension } from '$lib/components/editor/config/article';
import { EDITOR_IS_READONLY } from '$lib/constants/constants';
import { signature } from '$lib/lexical/signature';
import { yHeadlessConfig } from './config';
import { deleteBeforeMerge, readBeforeMerge, writeBeforeMerge } from './beforeMerge';
import { childrenWith, getContentPieces, isConflict, splitBlocks } from './pieces';
import { holds } from './utils';

/**
 * @typedef {import('$lib/lexical/signature').SerializedNode} SerializedNode
 * @typedef {{ id: string, base: SerializedNode | null, yours: SerializedNode | null, theirs: SerializedNode | null }} Conflict
 * A block the draft and others changed differently, or that the merge made into neither version.
 * @typedef {{ key: string, baseAt: number | null, conflicts: Conflict[], yours: string[], theirs: string[] }} Conflicts
 * `yours` and `theirs` are the ids of the top-level blocks of each version, in order.
 * @typedef {'yours' | 'theirs'} Side
 * @typedef {import('./beforeMerge').BeforeMerge} BeforeMerge
 * @typedef {import('./pieces').Chunk} Chunk
 */

/**
 * @param {SerializedNode | null} node
 */
const contentOf = (node) => (node ? signature(node) : null);

/**
 * @param {string} key
 */
const storageKey = (key) => `draftConflicts:${key}`;

/**
 * @param {string} key
 * @param {number | null} baseAt
 * @returns {Record<string, string>} What others had in each resolved block or chunk.
 */
const readResolved = (key, baseAt) => {
	try {
		const stored = JSON.parse(localStorage.getItem(storageKey(key)) ?? 'null');

		return stored?.baseAt === baseAt ? stored.blocks : {};
	} catch {
		return {};
	}
};

/**
 * @param {Conflicts} found
 */
export const resolutionsOf = (found) => readResolved(found.key, found.baseAt);

/**
 * FNV-1a, to keep what is stored per resolution short.
 * @param {string} text
 */
const hashOf = (text) => {
	let hash = 0x811c9dc5;

	for (let index = 0; index < text.length; index++) {
		hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193);
	}

	return (hash >>> 0).toString(36);
};

/**
 * @param {Conflict} conflict
 * @param {Chunk | null} chunk Null for the whole block.
 */
const resolutionOf = (conflict, chunk) => ({
	key: chunk ? `${conflict.id}@${chunk.key}` : conflict.id,
	theirs: hashOf(chunk ? getContentPieces(chunk.theirs) : String(contentOf(conflict.theirs))),
});

/**
 * Keeps a resolved conflict, or chunk of one, hidden until the article is saved or others change
 * it again.
 * @param {Conflicts} found
 * @param {Conflict} conflict
 * @param {Chunk | null} [chunk]
 */
export const resolveConflict = (found, conflict, chunk = null) => {
	const { key, theirs } = resolutionOf(conflict, chunk);
	const blocks = { ...resolutionsOf(found), [key]: theirs };

	try {
		localStorage.setItem(storageKey(found.key), JSON.stringify({ baseAt: found.baseAt, blocks }));
	} catch {
		// Without storage it shows again on the next visit.
	}
};

/**
 * What is left to choose in a conflict, against the block as the editor has it now.
 * @param {Record<string, string>} resolved
 * @param {Conflict} conflict
 * @param {SerializedNode | null} merged
 * @returns {Array<Chunk | null>} The conflicting chunks, or null for the whole block.
 */
export const openParts = (resolved, conflict, merged) => {
	const isResolved = (/** @type {Chunk | null} */ chunk) => {
		const { key, theirs } = resolutionOf(conflict, chunk);

		return resolved[key] === theirs;
	};

	if (isResolved(null)) {
		return [];
	}

	const chunks = splitBlocks({ ...conflict, merged });

	if (!chunks) {
		return [null];
	}

	return chunks.filter((chunk) => chunk.conflict && !isResolved(chunk));
};

/**
 * @param {import('lexical').LexicalNode} node
 * @returns {SerializedNode}
 */
const $toJSON = (node) => {
	const json = /** @type {SerializedNode} */ (node.exportJSON());

	return $isElementNode(node) ? { ...json, children: node.getChildren().map($toJSON) } : json;
};

/**
 * @typedef {{ order: string[], blocks: Map<string, SerializedNode> }} Blocks The top-level blocks by id.
 * @returns {Blocks}
 */
const $readBlocks = () => {
	/** @type {Blocks} */
	const read = { order: [], blocks: new Map() };

	for (const node of $getRoot().getChildren()) {
		const id = $getBlockId(node);

		if (id) {
			read.order.push(id);
			read.blocks.set(id, $toJSON(node));
		}
	}

	return read;
};

/**
 * Keeps the draft as it was before it is merged with a save it doesn't hold yet. The drafts store
 * keeps the merged draft from then on, so each later visit reads the one kept here.
 * @param {string} key
 * @param {import('./drafts').LoadedDraft | null} loaded
 * @param {Uint8Array | null} server A V1 update.
 * @returns {Promise<BeforeMerge | null>}
 */
export const keepBeforeMerge = async (key, loaded, server) => {
	if (!loaded?.hasUnsyncedEdits || !loaded.state || !server) {
		await deleteBeforeMerge(key);
		return null;
	}

	const read = await readBeforeMerge(key);
	const kept = read?.baseAt === loaded.baseAt ? read : null;

	if (holds(loaded.state, server)) {
		return kept;
	}

	// Saved again since an earlier merge: the draft was last made against the save merged then.
	const base = kept ? kept.theirs : loaded.base;

	if (!base) {
		return null;
	}

	/** @type {BeforeMerge} */
	const merging = { baseAt: loaded.baseAt, base, yours: loaded.state, theirs: server };

	await writeBeforeMerge(key, merging);

	return merging;
};

/**
 * Compares each block as it was when:
 * - the draft began
 * - in the draft
 * - as others saved it since
 * - and as the editor merged them.
 * @param {string} key
 * @param {BeforeMerge | null} kept
 * @param {import('lexical').LexicalEditor} editor Holding the merged article.
 * @returns {Conflicts | null}
 */
export const readConflicts = (key, kept, editor) => {
	if (!kept) {
		return null;
	}

	const config = yHeadlessConfig(articleExtension(null, EDITOR_IS_READONLY, null));
	const [was, yours, theirs] = [kept.base, kept.yours, kept.theirs].map((update) =>
		readYState(update, config, $readBlocks)
	);
	const merged = editor.read($readBlocks);
	const resolved = readResolved(key, kept.baseAt);
	const ids = new Set([...merged.order, ...yours.order, ...theirs.order]);

	/** @type {Conflict[]} */
	const conflicts = [];

	for (const id of ids) {
		const [before, mine, others, now] = [was, yours, theirs, merged].map(
			(version) => version.blocks.get(id) ?? null
		);
		const conflict = { id, base: before, yours: mine, theirs: others };

		// Their edits in a block the draft deleted end up in a block next to it, so the merge is
		// compared too.
		if (
			isConflict(contentOf(before), contentOf(mine), contentOf(others), contentOf(now)) &&
			openParts(resolved, conflict, now).length
		) {
			conflicts.push(conflict);
		}
	}

	if (!conflicts.length) {
		return null;
	}

	return { key, baseAt: kept.baseAt, conflicts, yours: yours.order, theirs: theirs.order };
};

/**
 * @param {string} id
 * @returns {SerializedNode | null}
 */
export const $readBlock = (id) => {
	const node = $getBlockById(id);

	return node ? $toJSON(node) : null;
};

/**
 * @param {Conflicts} found
 * @param {Conflict} conflict
 * @param {Side} side
 */
export const $useVersion = (found, conflict, side) => {
	const json = conflict[side];
	const current = $getBlockById(conflict.id);

	if (!json) {
		current?.remove();
		return;
	}

	const block = $parseSerializedNode(json);

	if (current) {
		current.replace(block);
		return;
	}

	const order = found[side];

	for (let index = order.indexOf(conflict.id) - 1; index >= 0; index--) {
		const before = $getBlockById(order[index]);

		if (before) {
			before.insertAfter(block);
			return;
		}
	}

	const first = $getRoot().getFirstChild();

	if (first) {
		first.insertBefore(block);
	} else {
		$getRoot().append(block);
	}
};

/**
 * Puts that side's version of one chunk in the block, as the editor has the rest of it.
 * @param {Conflict} conflict
 * @param {string} key The chunk's.
 * @param {Side} side
 */
export const $useChunk = (conflict, key, side) => {
	const node = $getBlockById(conflict.id);

	if (!node) {
		return;
	}

	const merged = $toJSON(node);
	const chunks = splitBlocks({ ...conflict, merged });

	if (chunks?.some((chunk) => chunk.key === key)) {
		node.replace($parseSerializedNode({ ...merged, children: childrenWith(chunks, key, side) }));
	}
};
