// Also run by scripts/checkUploads.js outside Vite, so imports must be relative and have extensions.
import { imageSize } from 'image-size';
import { getType } from './limits.js';
import { LIMITS } from './limits.server.js';
import { sniffMimetype } from './sniffMimetype.server.js';

/**
 * @typedef {{ type: import('./limits.js').MimetypeType, contentType: string, metadata: { mimetype: string, dimensions?: string } }} FileInfo
 */

/** @param {Uint8Array} start */
const getDimensions = (start) => {
	try {
		const dimensions = imageSize(start);

		return dimensions.width && dimensions.height ? dimensions : null;
	} catch {
		return null;
	}
};

/**
 * @param {Uint8Array} start The first 16KB of the file.
 * @returns {Promise<FileInfo | { error: string }>}
 */
export const getFileInfo = async (start) => {
	const { mimetype: contentType, ...detection } = (await sniffMimetype(start)) ?? {};
	const type = contentType && getType(LIMITS, contentType);

	if (!type) {
		return { error: 'Unsupported file type.' };
	}

	const mimetype = JSON.stringify(detection);

	if (type !== 'image') {
		return { type, contentType, metadata: { mimetype } };
	}

	const { maxWidth, maxHeight } = LIMITS.image;
	const dimensions = getDimensions(start);

	if (!dimensions) {
		return { error: "Couldn't read the image's width and height." };
	}

	if (dimensions.width > maxWidth || dimensions.height > maxHeight) {
		return {
			error: `The image is ${dimensions.width}x${dimensions.height}. Max is ${maxWidth}x${maxHeight}.`,
		};
	}

	return { type, contentType, metadata: { mimetype, dimensions: JSON.stringify(dimensions) } };
};

/**
 * @param {{ contentType: string | undefined, start: Uint8Array }} file
 * @param {string | null} expectedType
 * @returns {Promise<string | null>}
 */
export const getStoredFileError = async (file, expectedType) => {
	const info = await getFileInfo(file.start);

	if ('error' in info) {
		return info.error;
	}

	const contentType = expectedType ?? info.contentType;

	if (info.contentType !== contentType) {
		return `The file is ${info.contentType}, not ${contentType}.`;
	}

	if (file.contentType !== contentType) {
		return `The file was stored as ${file.contentType}, not ${contentType}.`;
	}

	return null;
};
