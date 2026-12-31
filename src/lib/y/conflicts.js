import * as Y from '@y/y';
import { $getBlockById, $getBlockId } from '@lexical/extension';
import { createYDoc } from '@lexical/y';
import { readYState } from '@lexical/y/headless';
import {
	$getRoot,
	$getSelection,
	$isElementNode,
	$parseSerializedNode,
	$setSelection,
} from 'lexical';

import { articleExtension } from '#lib/components/editor/config/article.js';
import { EDITOR_IS_READONLY } from '#lib/constants/constants.js';
import { signature } from '#lib/lexical/signature.js';
import { yHeadlessConfig } from './config';
import { deleteBeforeMerge, readBeforeMerge, writeBeforeMerge } from './beforeMerge';
import { createChildren, getContentPieces, isConflict, splitBlocks } from './pieces';
import { applyRemoteUpdate, containsUpdate } from './utils';

/**
 * @typedef {import('#lib/lexical/signature.js').SerializedNode} SerializedNode
 * @typedef {{ id: string, base: SerializedNode | null, yours: SerializedNode | null, theirs: SerializedNode | null }} Conflict
 * @typedef {{ key: string, baseAt: number | null, blocks: Conflict[], yoursOrder: string[], theirsOrder: string[] }} Conflicts
 * @typedef {'yours' | 'theirs'} Side
 * @typedef {import('./beforeMerge').BeforeMerge} BeforeMerge
 * @typedef {import('./pieces').Chunk} Chunk
 */

/**
 * @param {SerializedNode | null} node
 */
const getContent = (node) => (node ? signature(node) : null);

/**
 * @param {string} key
 */
const getStorageKey = (key) => `draftConflicts:${key}`;

/**
 * @param {string} key
 * @param {number | null} baseAt
 * @returns {Record<string, string>} A hash of theirs per resolved block or chunk.
 */
const readResolved = (key, baseAt) => {
	try {
		const record = JSON.parse(localStorage.getItem(getStorageKey(key)) ?? 'null');

		return record?.baseAt === baseAt ? record.blocks : {};
	} catch {
		return {};
	}
};

/**
 * @param {Conflicts} conflicts
 */
export const getResolutions = (conflicts) => readResolved(conflicts.key, conflicts.baseAt);

/**
 * FNV-1a hash
 * @param {string} text
 */
const getHash = (text) => {
	let hash = 0x811c9dc5;

	for (let index = 0; index < text.length; index++) {
		hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193);
	}

	return (hash >>> 0).toString(36);
};

/**
 * @param {Conflict} conflict
 * @param {Chunk | null} chunk
 */
const getResolution = (conflict, chunk) => ({
	key: chunk ? `${conflict.id}@${chunk.key}` : conflict.id,
	theirs: getHash(chunk ? getContentPieces(chunk.theirs) : String(getContent(conflict.theirs))),
});

/**
 * Hidden until others change it again.
 * @param {Conflicts} conflicts
 * @param {Conflict} conflict
 * @param {Chunk | null} [chunk]
 */
export const resolveConflict = (conflicts, conflict, chunk = null) => {
	const { key, theirs } = getResolution(conflict, chunk);
	const blocks = { ...getResolutions(conflicts), [key]: theirs };

	try {
		localStorage.setItem(
			getStorageKey(conflicts.key),
			JSON.stringify({ baseAt: conflicts.baseAt, blocks })
		);
	} catch {
		// Without storage it shows again next visit.
	}
};

/**
 * @param {Record<string, string>} resolved
 * @param {Conflict} conflict
 * @param {SerializedNode | null} merged
 * @returns {Array<Chunk | null>} null stands for the whole block.
 */
export const getOpenParts = (resolved, conflict, merged) => {
	const isResolved = (/** @type {Chunk | null} */ chunk) => {
		const { key, theirs } = getResolution(conflict, chunk);

		return resolved[key] === theirs;
	};

	if (isResolved(null)) {
		return [];
	}

	const chunks = splitBlocks({ ...conflict, merged });

	if (!chunks) {
		return [null];
	}

	return chunks.filter((chunk) => chunk.isConflict && !isResolved(chunk));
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
 * @typedef {{ order: string[], byId: Map<string, SerializedNode> }} Blocks
 * @returns {Blocks}
 */
const $readBlocks = () => {
	/** @type {Blocks} */
	const blocks = { order: [], byId: new Map() };

	for (const node of $getRoot().getChildren()) {
		const id = $getBlockId(node);

		if (id) {
			blocks.order.push(id);
			blocks.byId.set(id, $toJSON(node));
		}
	}

	return blocks;
};

/**
 * The drafts store only keeps the merged draft, so later visits read the one before from here.
 * @param {string} key
 * @param {import('./drafts').LoadedDraft | null} loaded
 * @param {Uint8Array | null} serverV1
 * @returns {Promise<BeforeMerge | null>}
 */
export const keepBeforeMerge = async (key, loaded, serverV1) => {
	if (!loaded?.hasUnsyncedEdits || !loaded.state || !serverV1) {
		await deleteBeforeMerge(key);
		return null;
	}

	const record = await readBeforeMerge(key);
	const existing = record?.baseAt === loaded.baseAt ? record : null;

	if (containsUpdate(loaded.state, serverV1)) {
		return existing;
	}

	// Saved again since an earlier merge, which the draft is based on now.
	const base = existing ? existing.theirs : loaded.base;

	if (!base) {
		return null;
	}

	/** @type {BeforeMerge} */
	const beforeMerge = { baseAt: loaded.baseAt, base, yours: loaded.state, theirs: serverV1 };

	await writeBeforeMerge(key, beforeMerge);

	return beforeMerge;
};

/**
 * @param {Uint8Array} stateV1
 * @param {Uint8Array} updateV1
 */
const canApplyInPlace = (stateV1, updateV1) => {
	const doc = createYDoc(stateV1);

	try {
		applyRemoteUpdate(doc, updateV1);

		return Y.snapshotContainsUpdate(Y.snapshot(doc), updateV1);
	} finally {
		doc.destroy();
	}
};

/**
 * @param {object} options
 * @param {string} options.key
 * @param {YDoc} options.doc
 * @param {import('lexical').LexicalEditor} options.editor
 * @param {Uint8Array | null} options.base
 * @param {Uint8Array} options.theirs
 * @param {number | null} options.baseAt
 * @returns {Promise<{ beforeMerge: BeforeMerge | null, conflicts: Conflicts | null } | null>} null when it takes a reload.
 */
export const mergeNewerSave = async ({ key, doc, editor, base, theirs, baseAt }) => {
	const yours = Y.encodeStateAsUpdate(doc);

	// Only a load integrates structs behind a gap (yjs/yjs#824).
	if (!canApplyInPlace(yours, theirs)) {
		return null;
	}

	/** @type {BeforeMerge | null} */
	const beforeMerge = base && { baseAt, base, yours, theirs };

	if (beforeMerge) {
		await writeBeforeMerge(key, beforeMerge).catch(console.error);
	}

	applyRemoteUpdate(doc, theirs);

	return { beforeMerge, conflicts: beforeMerge && readConflicts(key, beforeMerge, editor) };
};

/**
 * Compares each block as it was when:
 * - the draft began
 * - in the draft
 * - as others saved it since
 * - and as the editor merged them.
 * @param {string} key
 * @param {BeforeMerge | null} beforeMerge
 * @param {import('lexical').LexicalEditor} editor
 * @returns {Conflicts | null}
 */
export const readConflicts = (key, beforeMerge, editor) => {
	if (!beforeMerge) {
		return null;
	}

	const config = yHeadlessConfig(articleExtension(null, EDITOR_IS_READONLY, null));
	const [baseBlocks, yourBlocks, theirBlocks] = [
		beforeMerge.base,
		beforeMerge.yours,
		beforeMerge.theirs,
	].map((update) => readYState(update, config, $readBlocks));
	const mergedBlocks = editor.read($readBlocks);
	const resolved = readResolved(key, beforeMerge.baseAt);
	const ids = new Set([...mergedBlocks.order, ...yourBlocks.order, ...theirBlocks.order]);

	/** @type {Conflict[]} */
	const blocks = [];

	for (const id of ids) {
		const [base, yours, theirs, merged] = [baseBlocks, yourBlocks, theirBlocks, mergedBlocks].map(
			(version) => version.byId.get(id) ?? null
		);
		const conflict = { id, base, yours, theirs };

		// Their edits in a block the draft deleted end up in a block next to it, so the merge is
		// compared too.
		if (
			isConflict(getContent(base), getContent(yours), getContent(theirs), getContent(merged)) &&
			getOpenParts(resolved, conflict, merged).length
		) {
			blocks.push(conflict);
		}
	}

	if (!blocks.length) {
		return null;
	}

	return {
		key,
		baseAt: beforeMerge.baseAt,
		blocks,
		yoursOrder: yourBlocks.order,
		theirsOrder: theirBlocks.order,
	};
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
 * Lexical can't keep a selection in nodes that are replaced.
 * @param {import('lexical').LexicalNode} node
 * @param {import('lexical').LexicalNode} replacement
 */
const $replace = (node, replacement) => {
	const selectedNodes = $getSelection()?.getNodes() ?? [];

	if (selectedNodes.some((selected) => selected.is(node) || node.isParentOf(selected))) {
		$setSelection(null);
	}

	node.replace(replacement);
};

/**
 * @param {Conflicts} conflicts
 * @param {Conflict} conflict
 * @param {Side} side
 */
export const $useVersion = (conflicts, conflict, side) => {
	const json = conflict[side];
	const current = $getBlockById(conflict.id);

	if (!json) {
		current?.remove();
		return;
	}

	const block = $parseSerializedNode(json);

	if (current) {
		$replace(current, block);
		return;
	}

	const order = side === 'yours' ? conflicts.yoursOrder : conflicts.theirsOrder;

	for (let index = order.indexOf(conflict.id) - 1; index >= 0; index--) {
		const previous = $getBlockById(order[index]);

		if (previous) {
			previous.insertAfter(block);
			return;
		}
	}

	const firstBlock = $getRoot().getFirstChild();

	if (firstBlock) {
		firstBlock.insertBefore(block);
	} else {
		$getRoot().append(block);
	}
};

/**
 * @param {Conflict} conflict
 * @param {string} chunkKey
 * @param {Side} side
 */
export const $useChunk = (conflict, chunkKey, side) => {
	const node = $getBlockById(conflict.id);

	if (!node) {
		return;
	}

	const merged = $toJSON(node);
	const chunks = splitBlocks({ ...conflict, merged });

	if (chunks?.some((chunk) => chunk.key === chunkKey)) {
		$replace(
			node,
			$parseSerializedNode({ ...merged, children: createChildren(chunks, chunkKey, side) })
		);
	}
};
