import { expect, test } from 'vitest';

import { FailedUploadsError } from './FailedUploads';

const getMessage = (...messages: (string | undefined)[]) => {
	try {
		FailedUploadsError(
			messages.map((message, index) => ({ index, hash: `${index}`, message })),
			[]
		);
	} catch (err) {
		return (err as { body: { message: string } }).body.message;
	}
};

test('the reason an image was refused is in the message', () => {
	expect(getMessage(undefined)).toBe(
		"An image in this article doesn't exist or failed to upload. Remove or replace it and save again."
	);
	expect(getMessage('Unsupported file type.')).toBe(
		'An image in this article was refused. Unsupported file type. Remove or replace it and save again.'
	);
	expect(getMessage(undefined, 'Unsupported file type.')).toBe(
		"2 images in this article were refused, don't exist or failed to upload. Unsupported file type. Remove or replace them and save again."
	);
});
