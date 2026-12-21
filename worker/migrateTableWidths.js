import './registerDOM.js';

import { parentPort } from 'node:worker_threads';
import { base64ToUint8Array, uint8ArrayToBase64 } from 'uint8array-extras';

import { migrateTableWidths } from '$lib/y/tableWidths';
import { mergePostUpdatesV2 } from '$lib/y/utils';

/** @type {import('node:worker_threads').MessagePort} */ (parentPort).on(
	'message',
	async (/** @type {{ rows: string[] }} */ { rows }) => {
		const state = mergePostUpdatesV2(rows.map(base64ToUint8Array));
		const update = await migrateTableWidths(state);

		if (!update) {
			parentPort?.postMessage({ update: null });
			return;
		}

		parentPort?.postMessage({
			update: uint8ArrayToBase64(update),
			byteLength: update.byteLength,
			totalByteLength: mergePostUpdatesV2([state, update]).byteLength,
		});
	}
);
