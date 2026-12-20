/** @typedef {{ rank?: number, createdTimestamp: Date, id: string }} SearchCursor */

const RANK_PREFIX = /^(\d)_(.+)$/;

/**
 * @param {{ rank?: number, createdTimestamp: Date | string, id: string }} result
 */
export const toCursor = ({ rank, createdTimestamp, id }) => {
	const cursor = `${new Date(createdTimestamp).toISOString()}_${id}`;

	return rank === undefined ? cursor : `${rank}_${cursor}`;
};

/**
 * @param {string | null} cursor
 * @returns {SearchCursor | null}
 */
export const parseCursor = (cursor) => {
	if (!cursor) {
		return null;
	}

	const rankMatch = RANK_PREFIX.exec(cursor);
	const dateCursor = rankMatch ? rankMatch[2] : cursor;

	const split = dateCursor.indexOf('_');
	if (split < 0) {
		return null;
	}

	const createdTimestamp = new Date(dateCursor.slice(0, split));
	const id = dateCursor.slice(split + 1);
	if (Number.isNaN(createdTimestamp.getTime()) || !id) {
		return null;
	}

	return rankMatch
		? { rank: Number(rankMatch[1]), createdTimestamp, id }
		: { createdTimestamp, id };
};
