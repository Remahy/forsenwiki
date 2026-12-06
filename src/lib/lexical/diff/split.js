import {
	compare,
	createNodes,
	createPairEntry,
	createRows,
	createSameEntry,
	createWholeEntry,
} from './helpers';

/**
 * @typedef {import('./helpers').Step} Step
 * @typedef {import('./helpers').Entry} Entry
 * @typedef {'older' | 'newer'} Side
 */

/**
 * @param {Step[]} steps
 * @param {Side} side
 * @returns {Entry[]}
 */
const getEntries = (steps, side) =>
	steps.flatMap((step) => {
		switch (step.type) {
			case 'same':
				return [createSameEntry(step[side], step.fields)];
			case 'delete':
				return side === 'older' ? [createWholeEntry(step.older, 'delete')] : [];
			case 'insert':
				return side === 'newer' ? [createWholeEntry(step.newer, 'insert')] : [];
			case 'pair':
				return [
					step.isCut
						? createWholeEntry(step[side], side === 'older' ? 'delete' : 'insert')
						: createPairEntry(
								step[side],
								step,
								step.children && createNodes(getEntries(step.children, side))
							),
				];
		}
	});

/**
 * @type {import('./helpers').DiffView}
 */
export const diffSplit = (older, newer, { timeout, attribute } = {}) => {
	const { steps, isPartial } = compare(older, newer, timeout);

	const rows = createRows(steps, attribute, (step) =>
		/** @type {Side[]} */ (['older', 'newer']).map((side) =>
			getEntries([step], side).flatMap(({ node }) => (node ? [node] : []))
		)
	);

	return { rows, isPartial };
};
