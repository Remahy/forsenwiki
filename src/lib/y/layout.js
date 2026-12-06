import { getYLayoutInfo, migrateYState } from '@lexical/y/migrate';
import step3to4 from '@lexical/y/migrate/3to4';
import { createYDoc } from '@lexical/y/server';

import {
	convertUpdateFormatV1ToV2,
	convertUpdateFormatV2ToV1,
	mergePostUpdatesV2,
} from './utils.js';

// Imported rather than loaded so reads stay synchronous.
const STEPS = [step3to4];

/**
 * @param {YDoc} doc
 * @returns {number | null} null when the document needs no migration.
 */
export const getOlderLayout = (doc) => {
	const info = getYLayoutInfo(doc);

	return info.status === 'unsupported' && info.reason === 'older' ? info.layout : null;
};

/**
 * @param {Uint8Array} stateV1
 * @param {YDoc | null} doc `stateV1`
 */
const getLayout = (stateV1, doc) => {
	const tempDoc = doc ? null : createYDoc(stateV1);

	try {
		return getOlderLayout(/** @type {YDoc} */ (doc ?? tempDoc));
	} finally {
		tempDoc?.destroy();
	}
};

/**
 * @param {number} from
 */
const getSteps = (from) => STEPS.filter((step) => step.from >= from);

/**
 * @param {Uint8Array} stateV1
 * @param {YDoc | null} [doc] `stateV1`
 * @returns {Uint8Array | null} null when it is current.
 */
export function migrateLayout(stateV1, doc = null) {
	const from = getLayout(stateV1, doc);

	if (from === null) {
		return null;
	}

	return migrateYState(stateV1, getSteps(from), { pending: 'return' }).update;
}

/**
 * @param {Uint8Array} stateV2
 * @returns {Uint8Array} `stateV2` with its migration merged in or `stateV2` itself.
 */
export function withCurrentLayoutV2(stateV2) {
	const update = migrateLayout(convertUpdateFormatV2ToV1(stateV2));

	return update
		? mergePostUpdatesV2([/** @type {any} */ (stateV2), convertUpdateFormatV1ToV2(update)])
		: stateV2;
}

/**
 * @param {Uint8Array} stateV1
 * @returns {Uint8Array | null} null when the state is current.
 */
export function getReadableState(stateV1) {
	const from = getLayout(stateV1, null);

	return from === null
		? null
		: migrateYState(stateV1, getSteps(from), { pending: 'discard' }).state;
}
