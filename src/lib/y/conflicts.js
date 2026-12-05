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

import { articleExtension } from '$lib/components/editor/config/article';
import { EDITOR_IS_READONLY } from '$lib/constants/constants';
import { signature } from '$lib/lexical/signature';
import { yHeadlessConfig } from './config';
import { deleteBeforeMerge, readBeforeMerge, writeBeforeMerge } from './beforeMerge';
import { childrenWith, getContentPieces, isConflict, splitBlocks } from './pieces';
import { applyRemoteUpdate, holds } from './utils';

/**
 * @typedef {import('$lib/lexical/signature').SerializedNode} SerializedNode
 * @typedef {{ id: string, base: SerializedNode | null, yours: SerializedNode | null, theirs: SerializedNode | null }} Conflict
 * @typedef {{ key: string, baseAt: number | null, conflicts: Conflict[], yours: string[], theirs: string[] }} Conflicts
 *   `yours` and `theirs` hold each version's block order.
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
const storageKey = (key) => `draftConflicts:${key}`;

/**
 * @param {string} key
 * @param {number | null} baseAt
 * @returns {Record<string, string>} A hash of theirs per resolved block or chunk.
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
export const getResolutions = (found) => readResolved(found.key, found.baseAt);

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
 * @param {Conflicts} found
 * @param {Conflict} conflict
 * @param {Chunk | null} [chunk]
 */
export const resolveConflict = (found, conflict, chunk = null) => {
	const { key, theirs } = getResolution(conflict, chunk);
	const blocks = { ...getResolutions(found), [key]: theirs };

	try {
		localStorage.setItem(storageKey(found.key), JSON.stringify({ baseAt: found.baseAt, blocks }));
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
export const openParts = (resolved, conflict, merged) => {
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
 * @typedef {{ order: string[], blocks: Map<string, SerializedNode> }} Blocks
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

	const read = await readBeforeMerge(key);
	const kept = read?.baseAt === loaded.baseAt ? read : null;

	if (holds(loaded.state, serverV1)) {
		return kept;
	}

	// Saved again since an earlier merge, which the draft is based on now.
	const base = kept ? kept.theirs : loaded.base;

	if (!base) {
		return null;
	}

	/** @type {BeforeMerge} */
	const merging = { baseAt: loaded.baseAt, base, yours: loaded.state, theirs: serverV1 };

	await writeBeforeMerge(key, merging);

	return merging;
};

/**
 * @param {Uint8Array} stateV1
 * @param {Uint8Array} updateV1
 */
const appliesWhole = (stateV1, updateV1) => {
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
 * @returns {Promise<{ kept: BeforeMerge | null, found: Conflicts | null } | null>} null when it takes a reload.
 */
export const mergeNewerSave = async ({ key, doc, editor, base, theirs, baseAt }) => {
	const yours = Y.encodeStateAsUpdate(doc);

	// Only a load integrates structs behind a gap (yjs/yjs#824).
	if (!appliesWhole(yours, theirs)) {
		return null;
	}

	/** @type {BeforeMerge | null} */
	const kept = base && { baseAt, base, yours, theirs };

	if (kept) {
		await writeBeforeMerge(key, kept).catch(console.error);
	}

	applyRemoteUpdate(doc, theirs);

	return { kept, found: kept && readConflicts(key, kept, editor) };
};

/**
 * Compares each block as it was when:
 * - the draft began
 * - in the draft
 * - as others saved it since
 * - and as the editor merged them.
 * @param {string} key
 * @param {BeforeMerge | null} kept
 * @param {import('lexical').LexicalEditor} editor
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
			isConflict(getContent(before), getContent(mine), getContent(others), getContent(now)) &&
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
 * Lexical can't keep a selection in nodes that are replaced.
 * @param {import('lexical').LexicalNode} node
 * @param {import('lexical').LexicalNode} replacement
 */
const $replace = (node, replacement) => {
	const selected = $getSelection()?.getNodes() ?? [];

	if (selected.some((each) => each.is(node) || node.isParentOf(each))) {
		$setSelection(null);
	}

	node.replace(replacement);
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
		$replace(current, block);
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
			$parseSerializedNode({ ...merged, children: childrenWith(chunks, chunkKey, side) })
		);
	}
};
