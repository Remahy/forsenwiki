import { compare, createNodes, pairEntry, createRows, sameEntry, wholeEntry } from './helpers';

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
				return [sameEntry(step[side], step.fields)];
			case 'delete':
				return side === 'older' ? [wholeEntry(step.older, 'delete')] : [];
			case 'insert':
				return side === 'newer' ? [wholeEntry(step.newer, 'insert')] : [];
			case 'pair':
				return [
					step.cut
						? wholeEntry(step[side], side === 'older' ? 'delete' : 'insert')
						: pairEntry(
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
	const { steps, partial } = compare(older, newer, timeout);

	const rows = createRows(steps, attribute, (step) =>
		/** @type {Side[]} */ (['older', 'newer']).map((side) =>
			getEntries([step], side).flatMap(({ node }) => (node ? [node] : []))
		)
	);

	return { rows, partial };
};
