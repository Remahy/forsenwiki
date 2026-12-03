import { parentPort } from 'node:worker_threads';
import { convertUpdateFormatV1ToV2, convertUpdateFormatV2ToV1, mergeUpdatesV2 } from '@y/y';
import { base64ToUint8Array, uint8ArrayToBase64 } from 'uint8array-extras';

import { migrateLayout } from '../src/lib/y/layout.js';

/** @type {import('node:worker_threads').MessagePort} */ (parentPort).on(
	'message',
	(/** @type {{ rows: string[] }} */ { rows }) => {
		const state = mergeUpdatesV2(rows.map((row) => base64ToUint8Array(row)));
		const update = migrateLayout(convertUpdateFormatV2ToV1(state));

		if (!update) {
			parentPort?.postMessage({ update: null });
			return;
		}

		const updateV2 = convertUpdateFormatV1ToV2(update);

		parentPort?.postMessage({
			update: uint8ArrayToBase64(updateV2),
			byteLength: updateV2.byteLength,
			totalByteLength: mergeUpdatesV2([state, updateV2]).byteLength,
		});
	}
);
