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
 */

/**
 * @param {Step[]} steps
 * @returns {Entry[]}
 */
const getEntries = (steps) =>
	steps.flatMap((step) => {
		switch (step.type) {
			case 'same':
				return [createSameEntry(step.newer, step.fields)];
			case 'delete':
				return [createWholeEntry(step.older, 'delete')];
			case 'insert':
				return [createWholeEntry(step.newer, 'insert')];
			case 'pair':
				return step.isCut
					? [createWholeEntry(step.older, 'delete'), createWholeEntry(step.newer, 'insert')]
					: [
							createPairEntry(
								step.newer,
								step,
								step.children && createNodes(getEntries(step.children))
							),
						];
		}
	});

/**
 * @type {import('./helpers').DiffView}
 */
export const diffCombined = (older, newer, { timeout, attribute } = {}) => {
	const { steps, isPartial } = compare(older, newer, timeout);

	const rows = createRows(steps, attribute, (step) => [
		getEntries([step]).flatMap(({ node }) => (node ? [node] : [])),
	]);

	return { rows, isPartial };
};
