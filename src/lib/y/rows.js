/**
 * @typedef {'YJS13' | 'LEXICAL_Y'} YPostUpdateFormat
 * @typedef {{ format: YPostUpdateFormat }} FormattedRow
 */

export const YJS13 = /** @type {const} */ ('YJS13');
export const LEXICAL_Y = /** @type {const} */ ('LEXICAL_Y');

export const NOT_COMPARABLE_MESSAGE = 'This version is too old to be compared.';

/**
 * @template {FormattedRow} T
 * @param {T[]} rows
 */
export const getCurrentRows = (rows) => rows.filter((row) => row.format === LEXICAL_Y);

/**
 * @template {FormattedRow} T
 * @param {T[]} rows
 * @param {number} index
 */
export const getHistoryRows = (rows, index) => {
	const { format } = rows[index];

	return { format, rows: rows.slice(0, index + 1).filter((row) => row.format === format) };
};

/**
 * @param {...(FormattedRow | undefined)} rows
 */
export const canDiff = (...rows) => rows.every((row) => row?.format === LEXICAL_Y);
