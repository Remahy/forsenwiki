import { Y } from './index.mjs';

/**
 * @param {LegacyYDoc} yDoc
 */
export function encodeYDocToUpdateV2(yDoc) {
	return Y.encodeStateAsUpdateV2(yDoc);
}

/**
 * @param {LegacyYDoc} doc
 * @param {Uint8Array} diff
 * @param {any} [transactionOrigin]
 */
export function applyDiffToYDoc(doc, diff, transactionOrigin) {
	return Y.applyUpdate(doc, diff, transactionOrigin);
}

export function createNewYDoc() {
	return new Y.Doc();
}

/**
 * @param {Uint8Array} uint8ArrayContent
 */
export function convertUpdateFormatV2ToV1(uint8ArrayContent) {
	return Y.convertUpdateFormatV2ToV1(uint8ArrayContent);
}
