import { imageSize } from 'image-size';
import { ErrorWithCode } from '../errors/ErrorWithCode.js';
import { FileErrorCodes } from '../constants/fileErrorCodes.js';
import { LIMITS } from './limits.server.js';

const { maxWidth, maxHeight } = LIMITS.image;

/**
 * @param {Uint8Array} fileSnippet first 16KB of file
 * @throws {ErrorWithCode}
 */
export const validateImageDimensions = async (fileSnippet) => {
	const dimensions = imageSize(fileSnippet);

	if (!dimensions.width || !dimensions.height) {
		const error = new ErrorWithCode("Couldn't validate image dimensions.");
		error.code = FileErrorCodes.GENERIC;
		throw error;
	}

	if (dimensions.height > maxHeight) {
		const error = new ErrorWithCode(
			`Height is too large. Max is ${maxWidth}x${maxHeight} (${maxHeight}). Uploaded height size: ${dimensions.height}`
		);
		error.code = FileErrorCodes.DIMENSIONS_TOO_LARGE;
		throw error;
	}

	if (dimensions.width > maxWidth) {
		const error = new ErrorWithCode(
			`Width is too large. Max is ${maxWidth}x${maxHeight} (${maxWidth}). Uploaded width size: ${dimensions.width}`
		);
		error.code = FileErrorCodes.DIMENSIONS_TOO_LARGE;
		throw error;
	}

	return dimensions;
};
