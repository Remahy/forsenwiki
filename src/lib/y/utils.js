import * as Y from '@y/y';
import { createYDoc } from '@lexical/y';
import { base64ToUint8Array, uint8ArrayToBase64 } from 'uint8array-extras';

/**
 * @param {YDoc} yDoc
 */
export function encodeYDocToUpdateV2(yDoc) {
	return Y.encodeStateAsUpdateV2(yDoc);
}

/**
 * @param {YDoc} yDoc
 */
export function encodeYDocToUpdate(yDoc) {
	return Y.encodeStateAsUpdate(yDoc);
}

/**
 * @param {YDoc} yDoc
 */
export function encodeYDocToUpdateV2ToBase64(yDoc) {
	return uint8ArrayToBase64(encodeYDocToUpdateV2(yDoc));
}

/**
 * @param {Array<Pick<Prisma.YPostUpdate, 'content'>>} postUpdates
 */
export function postUpdatesToUint8Arr(postUpdates) {
	return postUpdates.map(
		({ content }) => /** @type {Uint8Array<ArrayBuffer>} */ (base64ToUint8Array(content))
	);
}

/**
 * @param {Array<Uint8Array<ArrayBuffer>>} arrOfUint8Arr
 */
export function mergePostUpdatesV2(arrOfUint8Arr) {
	return Y.mergeUpdatesV2(arrOfUint8Arr);
}

/**
 * @param {Uint8Array} update
 */
export function getStateVectorFromUpdateV2(update) {
	return Y.encodeStateVectorFromUpdateV2(update);
}

/**
 * @param {Uint8Array} newUpdate
 * @param {Uint8Array} existingStateVector
 */
export function diffUpdateUsingStateVectorV2(newUpdate, existingStateVector) {
	return Y.diffUpdateV2(newUpdate, existingStateVector);
}

/**
 * @param {Array<Pick<Prisma.YPostUpdate, 'content'>>} postUpdates
 */
export function yPostUpdatesV2ToBase64(postUpdates) {
	return uint8ArrayToBase64(mergePostUpdatesV2(postUpdatesToUint8Arr(postUpdates)));
}

/**
 * @param {Uint8Array} updateV2
 */
export function convertUpdateFormatV2ToV1(updateV2) {
	return Y.convertUpdateFormatV2ToV1(updateV2);
}

/**
 * @param {Uint8Array} updateV1
 */
export function convertUpdateFormatV1ToV2(updateV1) {
	return Y.convertUpdateFormatV1ToV2(updateV1);
}

/**
 * @param {YDoc} doc
 * @param {Uint8Array} updateV1
 */
export function applyRemoteUpdate(doc, updateV1) {
	Y.applyUpdate(doc, updateV1, { isUpdateRemote: true });
}

/**
 * @param {YDoc} doc
 * @param {Uint8Array} updateV2
 */
export function applyRemoteUpdateV2(doc, updateV2) {
	const update = convertUpdateFormatV2ToV1(updateV2);
	const diff = Y.diffUpdate(update, Y.encodeStateVector(doc));

	Y.applyUpdate(doc, diff, { isUpdateRemote: true });
}

/**
 * @param {YDoc} doc
 * @param {string} name
 */
export function hasSharedContent(doc, name) {
	/** @type {any} */
	const type = doc.share.get(name);

	if (type === undefined) {
		return false;
	}

	if (type._map.size > 0) {
		return true;
	}

	for (let item = type._start; item !== null; item = item.right) {
		if (!item.deleted) {
			return true;
		}
	}

	return false;
}

const LEGACY_ROOTS = ['root', 'root-v2'];

/**
 * Also true when the legacy content was deleted.
 * @param {YDoc} doc
 */
export function hasLegacyData(doc) {
	return LEGACY_ROOTS.some((name) => {
		/** @type {any} */
		const type = doc.share.get(name);

		return type !== undefined && (type._map.size > 0 || type._start !== null);
	});
}

/**
 * @param {Uint8Array} stateV1
 * @param {Uint8Array} updateV1
 */
export function containsUpdate(stateV1, updateV1) {
	const doc = createYDoc(stateV1);

	try {
		return Y.snapshotContainsUpdate(Y.snapshot(doc), updateV1);
	} finally {
		doc.destroy();
	}
}
