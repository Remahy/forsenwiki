import { error } from '@sveltejs/kit';
import { labelBlocks } from './ErrorBlocks';

/**
 * @param {import('$lib/s3/validateUploads.server').FailedUpload[]} failedUploads
 * @param {string[]} blockIds
 */
export const FailedUploadsError = (failedUploads, blockIds) => {
	const count = failedUploads.length;
	const reasons = [...new Set(failedUploads.flatMap(({ message }) => message ?? []))].join(' ');

	const problem =
		count === 1
			? `An image in this article ${reasons ? 'was refused' : "doesn't exist or failed to upload"}.`
			: `${count} images in this article ${reasons ? "were refused, don't exist" : "don't exist"} or failed to upload.`;
	const advice = `Remove or replace ${count === 1 ? 'it' : 'them'} and save again.`;

	error(400, {
		message: [problem, reasons, advice].filter(Boolean).join(' '),
		blocks: labelBlocks(blockIds, 'image'),
	});
};
