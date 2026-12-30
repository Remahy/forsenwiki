import util from 'node:util';
import { fileTypeFromBuffer } from 'file-type';
import { MagikaNode } from 'magika/node';
import { FILE_TYPES } from './limits.js';
import { LIMITS } from './limits.server.js';

/** @type {Record<string, string>} */
const MAGIKA_TYPES = {
	...Object.fromEntries(
		FILE_TYPES.flatMap((type) => LIMITS[type].types).map((type) => [type.split('/')[1], type])
	),
	jpg: 'image/jpeg',
	webm: 'audio/webm',
	mp3: 'audio/mpeg',
	docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
	doc: 'application/msword',
	txt: 'text/plain',
	md: 'text/markdown',
};

// @tensorflow/tfjs-node still calls this, Node 23 removed it.
// @ts-ignore
util.isNullOrUndefined ??= (/** @type {unknown} */ value) => value === null || value === undefined;

/**
 * @type {Promise<any> | null}
 */
let loading = null;

const getMagika = () => {
	// @ts-ignore
	loading ??= MagikaNode.create().catch((/** @type {unknown} */ err) => {
		loading = null;
		throw err;
	});

	return loading;
};

/**
 * @param {Uint8Array} fileSnippet first 16KB of file
 */
export const sniffMimetype = async (fileSnippet) => {
	const ft = await fileTypeFromBuffer(fileSnippet);

	if (ft?.mime) {
		return { mimetype: ft.mime, source: 'file-type', metadata: JSON.stringify(ft) };
	}

	const magika = await getMagika();
	/** @type {{ status: 'ok', prediction: { score: number, output: { label: string, is_text: boolean } } }} */
	const detected = await magika.identifyBytes(fileSnippet);

	if (detected.status !== 'ok') {
		return null;
	}

	return {
		mimetype: MAGIKA_TYPES[detected.prediction.output.label],
		source: 'magika',
		metadata: JSON.stringify(detected.prediction),
	};
};
