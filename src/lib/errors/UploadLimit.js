import { UPLOAD_LIMIT } from '#lib/constants/content.js';
import { ErrorWithCode } from './ErrorWithCode';

/** @param {string} message */
export const UploadLimitError = (message) => {
	const err = new ErrorWithCode(message);
	err.code = UPLOAD_LIMIT;

	return err;
};
