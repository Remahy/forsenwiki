import { blockIdState } from '@lexical/extension';

/**
 * @typedef {import('lexical').SerializedLexicalNode & { children?: SerializedNode[], $?: Record<string, unknown> }} SerializedNode
 * @typedef {{ root: { children: SerializedNode[] } }} SerializedState
 */

/**
 * @param {SerializedNode} node
 * @returns {Record<string, unknown> | undefined}
 */
const stateWithoutBlockId = ({ $: state }) => {
	if (!state) {
		return undefined;
	}

	const rest = { ...state };
	delete rest[blockIdState.key];

	return Object.keys(rest).length ? rest : undefined;
};

/**
 * @param {unknown} value
 * @returns {unknown}
 */
const sorted = (value) => {
	if (Array.isArray(value)) {
		return value.map(sorted);
	}

	if (value !== null && typeof value === 'object') {
		const record = /** @type {Record<string, unknown>} */ (value);

		return Object.fromEntries(
			Object.keys(record)
				.sort()
				.map((key) => [key, sorted(record[key])])
		);
	}

	return value;
};

/**
 * Block ids are left out because they differ per document.
 * @param {SerializedNode} node
 * @returns {unknown}
 */
const content = (node) => ({
	...node,
	$: stateWithoutBlockId(node),
	children: node.children?.map(content),
});

/**
 * @param {SerializedNode} node
 */
export const signature = (node) => JSON.stringify(sorted(content(node)));
