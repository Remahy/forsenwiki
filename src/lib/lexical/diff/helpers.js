import { blockIdState } from '@lexical/extension';
import { diffArrays } from 'diff';
import { TEXT_TYPE_TO_FORMAT } from 'lexical';

import { COMPARE_BUDGET } from '#lib/diff/constants.js';
import { DIFF_STATE_KEY } from '#lib/y/diffState.js';
import { signature } from '../signature';

/**
 * @typedef {import('../signature').SerializedNode} SerializedNode
 * @typedef {import('../signature').SerializedState} SerializedState
 * @typedef {import('#lib/y/diffState.js').DiffMark} DiffMark
 * @typedef {import('#lib/y/diffState.js').DiffFields} DiffFields
 * @typedef {{ by?: string, at?: number }} Author
 * @typedef {{ id: number, node: SerializedNode }} Wrapper
 * @typedef {{ key: string, wrappers: Wrapper[], node: SerializedNode, text?: string }} Item
 * @typedef {{ item: Item, mark?: DiffMark, node?: SerializedNode }} Entry
 * @typedef {{ older: number, newer: number }} BlockNumbers One-based top-level block numbers.
 * @typedef {{ columns: SerializedNode[][], start?: BlockNumbers }} DiffRow One column per shown side.
 * @typedef {{ deadline: number, isPartial: boolean, wrappers: number }} Context
 * @typedef {{ type: 'same', older: Item, newer: Item, fields?: DiffFields }} SameStep
 * @typedef {{ type: 'delete', older: Item }} DeleteStep
 * @typedef {{ type: 'insert', newer: Item }} InsertStep
 * @typedef {{ type: 'pair', older: Item, newer: Item, isChanged: boolean, isCut?: boolean, mark?: DiffMark, children?: Step[] | null }} PairStep `isCut` when there was no time left to compare the two.
 * @typedef {SameStep | DeleteStep | InsertStep | PairStep} Step
 *
 * @typedef {Object} DiffOptions
 * @property {number} [timeout] In milliseconds.
 * @property {(ids: { older?: string, newer?: string }) => Author | undefined} [attribute]
 *
 * @typedef {(older: SerializedState, newer: SerializedState, options?: DiffOptions) => { rows: DiffRow[], isPartial: boolean }} DiffView
 */

export const INLINE_WRAPPERS = new Set(['link', 'a-link']);

const IGNORED_FIELDS = new Set([
	'children',
	'$',
	'type',
	'version',
	'direction',
	'textFormat',
	'textStyle',
]);

/** @type {Record<string, string[]>} */
const DERIVED_FIELDS = { listitem: ['value'] };

const WORDS = /\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu;

/**
 * @param {SerializedNode} node
 */
const isText = (node) =>
	node.type === 'text' && typeof (/** @type {any} */ (node).text) === 'string';

/**
 * @param {SerializedNode | null | undefined} node
 * @returns {string | undefined}
 */
export const getSerializedBlockId = (node) =>
	/** @type {string | undefined} */ (node?.$?.[blockIdState.key]);

/**
 * @param {SerializedNode} node
 * @param {DiffMark} [mark]
 * @returns {SerializedNode}
 */
const setMark = (node, mark) => {
	const state = { ...node.$ };

	delete state[blockIdState.key];

	if (mark) {
		state[DIFF_STATE_KEY] = mark;
	}

	return { ...node, $: Object.keys(state).length ? state : undefined };
};

/**
 * @param {SerializedNode} node
 * @param {DiffMark['type']} type
 * @returns {SerializedNode}
 */
const markAll = (node, type) => ({
	...setMark(node, { type }),
	...(node.children ? { children: node.children.map((child) => markAll(child, type)) } : {}),
});

/**
 * @param {DiffFields} fields
 * @param {string} name
 * @param {unknown} before
 * @param {unknown} after
 */
const addField = (fields, name, before, after) => {
	if (JSON.stringify(before) !== JSON.stringify(after)) {
		fields[name] = { __old: before, __new: after };
	}
};

/**
 * @param {DiffFields} fields
 * @param {number} before
 * @param {number} after
 */
const addFormats = (fields, before, after) => {
	for (const [name, flag] of Object.entries(TEXT_TYPE_TO_FORMAT)) {
		const hadFlag = (before & flag) !== 0;
		const hasFlag = (after & flag) !== 0;

		if (hadFlag !== hasFlag) {
			fields[name] = hadFlag ? { __old: true } : { __new: true };
		}
	}
};

/**
 * @param {SerializedNode} older
 * @param {SerializedNode} newer
 * @returns {DiffFields}
 */
const getChangedFields = (older, newer) => {
	/** @type {DiffFields} */
	const fields = {};
	/** @type {Record<string, unknown>} */
	const olderFields = older;
	/** @type {Record<string, unknown>} */
	const newerFields = newer;

	if (older.type !== newer.type) {
		fields.type = { __old: older.type, __new: newer.type };
	}

	for (const name of new Set([...Object.keys(olderFields), ...Object.keys(newerFields)])) {
		if (
			IGNORED_FIELDS.has(name) ||
			DERIVED_FIELDS[newer.type]?.includes(name) ||
			(name === 'text' && isText(older) && isText(newer))
		) {
			continue;
		}

		if (
			name === 'format' &&
			typeof olderFields.format === 'number' &&
			typeof newerFields.format === 'number'
		) {
			addFormats(fields, olderFields.format, newerFields.format);
		} else {
			addField(fields, name, olderFields[name], newerFields[name]);
		}
	}

	return fields;
};

/**
 * @param {DiffFields} fields
 * @param {Item} older
 * @param {Item} newer
 */
const addWrapperFields = (fields, older, newer) => {
	const depth = Math.max(older.wrappers.length, newer.wrappers.length);

	for (let index = 0; index < depth; index++) {
		const olderWrapper = older.wrappers[index]?.node;
		const newerWrapper = newer.wrappers[index]?.node;

		if (olderWrapper && newerWrapper && olderWrapper.type === newerWrapper.type) {
			for (const [name, change] of Object.entries(getChangedFields(olderWrapper, newerWrapper))) {
				fields[`${newerWrapper.type} ${name}`] = change;
			}
		} else {
			/** @param {any} node */
			const describe = (node) => node && (node.url ?? true);

			if (olderWrapper) {
				fields[olderWrapper.type] = {
					...fields[olderWrapper.type],
					__old: describe(olderWrapper),
				};
			}

			if (newerWrapper) {
				fields[newerWrapper.type] = {
					...fields[newerWrapper.type],
					__new: describe(newerWrapper),
				};
			}
		}
	}
};

/**
 * @param {SerializedNode[]} children
 * @param {Context} context
 * @param {boolean} isFlat
 * @param {Wrapper[]} [wrappers]
 * @param {Item[]} [items]
 */
const getItems = (children, context, isFlat, wrappers = [], items = []) => {
	for (const node of children) {
		if (isFlat && isText(node)) {
			for (const text of /** @type {string} */ (/** @type {any} */ (node).text).match(WORDS) ??
				[]) {
				items.push({ key: `w${text}`, wrappers, node, text });
			}
		} else if (isFlat && INLINE_WRAPPERS.has(node.type) && node.children) {
			const { children: wrapped, ...wrapper } = node;

			getItems(
				wrapped,
				context,
				isFlat,
				[...wrappers, { id: context.wrappers++, node: wrapper }],
				items
			);
		} else {
			items.push({ key: `n${signature(node)}`, wrappers, node });
		}
	}

	return items;
};

/**
 * @param {Item} older
 * @param {Item} newer
 * @param {Context} context
 * @returns {PairStep}
 */
const comparePair = (older, newer, context) => {
	// When there is no time left then an unchanged block shouldn't be shown as a change.
	if (older.key === newer.key) {
		return { type: 'pair', older, newer, isChanged: false };
	}

	if (performance.now() > context.deadline) {
		context.isPartial = true;

		return { type: 'pair', older, newer, isChanged: true, isCut: true };
	}

	const fields = getChangedFields(older.node, newer.node);
	const children =
		older.node.children && newer.node.children
			? diffItems(
					getItems(older.node.children, context, true),
					getItems(newer.node.children, context, true),
					context
				)
			: null;
	const hasFields = Object.keys(fields).length > 0;
	const isChanged = hasFields || !!children?.isChanged;

	return {
		type: 'pair',
		older,
		newer,
		isChanged,
		mark: isChanged ? { type: 'change', ...(hasFields ? { fields } : {}) } : undefined,
		children: children?.steps ?? null,
	};
};

/**
 * By block id or the next node of the same type.
 * @param {Item[]} removed
 * @param {Item[]} added
 * @returns {Map<Item, Item>}
 */
const pairUp = (removed, added) => {
	/** @type {Map<Item, Item>} */
	const pairs = new Map();
	/** @type {Set<Item>} */
	const matched = new Set();

	const getNodeItems = (/** @type {Item[]} */ items) =>
		items.filter((item) => item.text === undefined);

	/** @type {Map<string, Item>} */
	const byId = new Map();

	for (const item of getNodeItems(added)) {
		const id = getSerializedBlockId(item.node);

		if (id !== undefined) {
			byId.set(id, item);
		}
	}

	for (const item of getNodeItems(removed)) {
		const match = byId.get(getSerializedBlockId(item.node) ?? '');

		if (match && !matched.has(match)) {
			pairs.set(item, match);
			matched.add(match);
		}
	}

	const unmatched = getNodeItems(added).filter((item) => !matched.has(item));

	for (const item of getNodeItems(removed)) {
		if (pairs.has(item)) {
			continue;
		}

		const index = unmatched.findIndex((candidate) => candidate.node.type === item.node.type);

		if (index !== -1) {
			pairs.set(item, unmatched[index]);
			unmatched.splice(0, index + 1);
		}
	}

	return pairs;
};

/**
 * The blocks that are in both versions under the same id and in the same order.
 * @param {Item[]} older
 * @param {Item[]} newer
 * @returns {Array<[older: number, newer: number]>}
 */
const getAnchors = (older, newer) => {
	/**
	 * @param {Item[]} items
	 * @returns {Map<string, number>}
	 */
	const getPositions = (items) => {
		/** @type {Map<string, number>} */
		const positions = new Map();
		/** @type {Set<string>} */
		const repeated = new Set();

		items.forEach((item, index) => {
			const id = item.text === undefined ? getSerializedBlockId(item.node) : undefined;

			if (id === undefined) {
				return;
			}

			if (positions.has(id)) {
				repeated.add(id);
			}

			positions.set(id, index);
		});

		for (const id of repeated) {
			positions.delete(id);
		}

		return positions;
	};

	const inOlder = getPositions(older);

	if (!inOlder.size) {
		return [];
	}

	const inNewer = getPositions(newer);

	/** @type {Array<[older: number, newer: number]>} */
	const shared = [];

	for (const [id, index] of inOlder) {
		const newerIndex = inNewer.get(id);

		if (newerIndex !== undefined) {
			shared.push([index, newerIndex]);
		}
	}

	// `ends[n]` is the last pair of the best run of n + 1.
	/** @type {number[]} */
	const ends = [];
	/** @type {number[]} */
	const previous = [];

	shared.forEach(([, newerIndex], index) => {
		let low = 0;
		let high = ends.length;

		while (low < high) {
			const middle = (low + high) >> 1;

			if (shared[ends[middle]][1] < newerIndex) {
				low = middle + 1;
			} else {
				high = middle;
			}
		}

		previous[index] = low ? ends[low - 1] : -1;
		ends[low] = index;
	});

	/** @type {Array<[older: number, newer: number]>} */
	const anchors = [];

	for (let index = ends.at(-1) ?? -1; index !== -1; index = previous[index]) {
		anchors.push(shared[index]);
	}

	return anchors.reverse();
};

/**
 * Match blocks with the same id. Anything between them is compared by content instead.
 * @param {Item[]} older
 * @param {Item[]} newer
 * @param {Context} context
 * @returns {{ steps: Step[], isChanged: boolean }}
 */
const diffItems = (older, newer, context) => {
	const anchors = getAnchors(older, newer);

	if (!anchors.length) {
		return diffRun(older, newer, context);
	}

	/** @type {Step[]} */
	const steps = [];
	let isChanged = false;
	let from = 0;
	let to = 0;

	for (const [olderIndex, newerIndex] of [...anchors, [older.length, newer.length]]) {
		if (olderIndex > from || newerIndex > to) {
			const between = diffRun(older.slice(from, olderIndex), newer.slice(to, newerIndex), context);

			isChanged ||= between.isChanged;

			for (const step of between.steps) {
				steps.push(step);
			}
		}

		if (olderIndex < older.length) {
			const pair = comparePair(older[olderIndex], newer[newerIndex], context);

			isChanged ||= pair.isChanged;
			steps.push(pair);
		}

		from = olderIndex + 1;
		to = newerIndex + 1;
	}

	return { steps, isChanged };
};

/**
 * @param {Item[]} older
 * @param {Item[]} newer
 * @param {Context} context
 * @returns {{ steps: Step[], isChanged: boolean }}
 */
const diffRun = (older, newer, context) => {
	const parts = diffArrays(
		older.map(({ key }) => key),
		newer.map(({ key }) => key),
		{ timeout: Math.max(1, context.deadline - performance.now()) }
	);

	if (!parts) {
		context.isPartial = true;
	}

	/** @type {Step[]} */
	const steps = [];
	let isChanged = false;

	/**
	 * @param {Item} olderItem
	 * @param {Item} newerItem
	 */
	const pushSame = (olderItem, newerItem) => {
		/** @type {DiffFields} */
		const fields = {};

		if (olderItem.text !== undefined) {
			Object.assign(fields, getChangedFields(olderItem.node, newerItem.node));
			addWrapperFields(fields, olderItem, newerItem);
		}

		if (Object.keys(fields).length) {
			isChanged = true;
			steps.push({ type: 'same', older: olderItem, newer: newerItem, fields });
		} else {
			steps.push({ type: 'same', older: olderItem, newer: newerItem });
		}
	};

	/**
	 * @param {Item} item
	 */
	const pushDelete = (item) => {
		isChanged = true;
		steps.push({ type: 'delete', older: item });
	};

	/**
	 * @param {Item} item
	 */
	const pushInsert = (item) => {
		isChanged = true;
		steps.push({ type: 'insert', newer: item });
	};

	/**
	 * @param {Item[]} removed
	 * @param {Item[]} added
	 */
	const diffCharacters = (removed, added) => {
		const splitCharacters = (/** @type {Item[]} */ items) =>
			items.flatMap((item) =>
				[.../** @type {string} */ (item.text)].map((text) => ({ ...item, text }))
			);

		const olderCharacters = splitCharacters(removed);
		const newerCharacters = splitCharacters(added);
		const shortest = Math.min(olderCharacters.length, newerCharacters.length);

		let start = 0;

		while (start < shortest && olderCharacters[start].text === newerCharacters[start].text) {
			start++;
		}

		let end = 0;

		while (
			end < shortest - start &&
			olderCharacters[olderCharacters.length - 1 - end].text ===
				newerCharacters[newerCharacters.length - 1 - end].text
		) {
			end++;
		}

		for (let index = 0; index < start; index++) {
			pushSame(olderCharacters[index], newerCharacters[index]);
		}

		olderCharacters.slice(start, olderCharacters.length - end).forEach(pushDelete);
		newerCharacters.slice(start, newerCharacters.length - end).forEach(pushInsert);

		for (let index = end; index > 0; index--) {
			pushSame(
				olderCharacters[olderCharacters.length - index],
				newerCharacters[newerCharacters.length - index]
			);
		}
	};

	/**
	 * @param {Item[]} removed
	 * @param {Item[]} added
	 */
	const resolve = (removed, added) => {
		if (
			removed.length &&
			added.length &&
			[...removed, ...added].every((item) => item.text !== undefined)
		) {
			diffCharacters(removed, added);
			return;
		}

		const pairs = pairUp(removed, added);
		const matches = new Set(pairs.values());
		let next = 0;

		const insertUntil = (/** @type {number} */ end) => {
			for (; next < end; next++) {
				if (!matches.has(added[next])) {
					pushInsert(added[next]);
				}
			}
		};

		for (const item of removed) {
			const match = pairs.get(item);

			if (!match) {
				pushDelete(item);
				continue;
			}

			insertUntil(added.indexOf(match));

			const pair = comparePair(item, match, context);

			isChanged ||= pair.isChanged;
			steps.push(pair);
		}

		insertUntil(added.length);
	};

	let from = 0;
	let to = 0;
	/** @type {Item[]} */
	let removed = [];
	/** @type {Item[]} */
	let added = [];

	for (const part of parts ?? [
		{ removed: true, added: false, count: older.length },
		{ removed: false, added: true, count: newer.length },
	]) {
		if (part.removed) {
			removed = removed.concat(older.slice(from, (from += part.count)));
		} else if (part.added) {
			added = added.concat(newer.slice(to, (to += part.count)));
		} else {
			if (removed.length || added.length) {
				resolve(removed, added);
				removed = [];
				added = [];
			}

			for (let index = 0; index < part.count; index++) {
				pushSame(older[from++], newer[to++]);
			}
		}
	}

	if (removed.length || added.length) {
		resolve(removed, added);
	}

	return { steps, isChanged };
};

/**
 * @param {SerializedState} older
 * @param {SerializedState} newer
 * @param {number} [timeout] In milliseconds.
 * @returns {{ steps: Step[], isPartial: boolean }}
 */
export const compare = (older, newer, timeout = COMPARE_BUDGET) => {
	/** @type {Context} */
	const context = { deadline: performance.now() + timeout, isPartial: false, wrappers: 0 };

	const { steps } = diffItems(
		getItems(older.root.children, context, false),
		getItems(newer.root.children, context, false),
		context
	);

	return { steps, isPartial: context.isPartial };
};

/**
 * @param {Item} item
 * @param {DiffFields} [fields]
 * @returns {Entry}
 */
export const createSameEntry = (item, fields) => ({
	item,
	...(fields ? { mark: { type: 'change', fields } } : {}),
});

/**
 * @param {Item} item
 * @param {'delete' | 'insert'} type
 * @returns {Entry}
 */
export const createWholeEntry = (item, type) => ({
	item,
	mark: { type },
	node: markAll(item.node, type),
});

/**
 * @param {Item} item Of either side of the pair.
 * @param {PairStep} step
 * @param {SerializedNode[] | null | undefined} children
 * @returns {Entry}
 */
export const createPairEntry = (item, step, children) =>
	step.isChanged
		? { item, node: { ...setMark(item.node, step.mark), ...(children ? { children } : {}) } }
		: { item };

/**
 * @param {Entry[]} entries
 * @param {number} [depth]
 * @returns {SerializedNode[]}
 */
export const createNodes = (entries, depth = 0) => {
	/** @type {SerializedNode[]} */
	const nodes = [];

	for (let index = 0; index < entries.length;) {
		const { item, mark, node } = entries[index];
		const wrapper = item.wrappers[depth];

		if (wrapper) {
			let end = index;

			while (end < entries.length && entries[end].item.wrappers[depth]?.id === wrapper.id) {
				end++;
			}

			nodes.push({ ...wrapper.node, children: createNodes(entries.slice(index, end), depth + 1) });
			index = end;
		} else if (item.text === undefined) {
			nodes.push(node ?? item.node);
			index++;
		} else {
			const markKey = JSON.stringify(mark ?? null);
			let text = '';

			while (
				index < entries.length &&
				entries[index].item.node === item.node &&
				entries[index].item.wrappers.length === depth &&
				JSON.stringify(entries[index].mark ?? null) === markKey
			) {
				text += entries[index++].item.text;
			}

			nodes.push(/** @type {SerializedNode} */ ({ ...setMark(item.node, mark), text }));
		}
	}

	return nodes;
};

/**
 * @param {SerializedNode} node
 * @param {Author | undefined} author
 * @returns {SerializedNode}
 */
const addAuthor = (node, author) => {
	const mark = /** @type {DiffMark | undefined} */ (node.$?.[DIFF_STATE_KEY]);

	return {
		...node,
		...(mark ? { $: { ...node.$, [DIFF_STATE_KEY]: JSON.stringify({ ...mark, ...author }) } } : {}),
		...(node.children ? { children: node.children.map((child) => addAuthor(child, author)) } : {}),
	};
};

/**
 * The changed top-level steps numbered by where they are in either version.
 * @param {Step[]} steps
 * @param {DiffOptions['attribute']} attribute
 * @param {(step: Step) => SerializedNode[][]} getColumns
 * @returns {DiffRow[]}
 */
export const createRows = (steps, attribute, getColumns) => {
	/** @type {DiffRow[]} */
	const rows = [];
	let olderBlock = 1;
	let newerBlock = 1;
	let adjacent = false;

	for (const step of steps) {
		const start = { older: olderBlock, newer: newerBlock };
		const olderItem = step.type === 'insert' ? undefined : step.older;
		const newerItem = step.type === 'delete' ? undefined : step.newer;

		olderBlock += olderItem ? 1 : 0;
		newerBlock += newerItem ? 1 : 0;

		if (step.type === 'same' || (step.type === 'pair' && !step.isChanged)) {
			adjacent = false;
			continue;
		}

		const author = attribute?.({
			older: getSerializedBlockId(olderItem?.node),
			newer: getSerializedBlockId(newerItem?.node),
		});

		rows.push({
			columns: getColumns(step).map((column) => column.map((node) => addAuthor(node, author))),
			...(adjacent ? {} : { start }),
		});

		adjacent = true;
	}

	return rows;
};
