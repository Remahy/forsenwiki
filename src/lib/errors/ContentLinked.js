import { CONTENT_IN_USE } from '#lib/constants/content.js';
import { ErrorWithCode } from './ErrorWithCode';

/** @param {number} links */
export const ContentLinkedError = (links) => {
	const err = new ErrorWithCode(
		`This content is linked from ${links} page${links === 1 ? '' : 's'} and cannot be deleted. Remove the links first.`
	);
	err.code = CONTENT_IN_USE;

	return err;
};
