import './registerDOM.js';

import { base64ToUint8Array, uint8ArrayToBase64 } from 'uint8array-extras';

import { migrateTableWidths } from '#lib/y/tableWidths.js';
import { mergePostUpdatesV2 } from '#lib/y/utils.js';
import { handleJobs } from './handleJobs.js';
import { toHTMLWorker } from './toHTML/toHTML.js';

/**
 * @param {string[]} rows
 */
const mergeRows = (rows) => mergePostUpdatesV2(rows.map(base64ToUint8Array));

/**
 * @param {string[]} rows
 */
const migrate = async (rows) => {
	const state = mergeRows(rows);
	const update = await migrateTableWidths(state);

	if (!update) {
		return { update: null };
	}

	return {
		update: uint8ArrayToBase64(update),
		byteLength: update.byteLength,
		totalByteLength: mergePostUpdatesV2([state, update]).byteLength,
	};
};

handleJobs(
	(
		/** @type {{ job: 'migrate', rows: string[] } | { job: 'render', rows: string[], titles?: Record<string, string> }} */ data
	) =>
		data.job === 'migrate'
			? migrate(data.rows)
			: toHTMLWorker({
					config: 'article',
					update: uint8ArrayToBase64(mergeRows(data.rows)),
					titles: data.titles,
				})
);
