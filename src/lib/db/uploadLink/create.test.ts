import { beforeEach, expect, test, vi } from 'vitest';

import { UPLOAD_LIMIT } from '#lib/constants/content.js';
import { createUploadLinks } from './create';

const env = vi.hoisted((): Record<string, string | undefined> => ({
	UPLOAD_MAX_FILES_PER_HOUR: undefined,
	UPLOAD_MAX_GIB_PER_DAY: undefined,
}));

vi.mock('$app/env/private', () => env);

const tx = {
	$queryRaw: vi.fn(),
	uploadLink: { findMany: vi.fn(), createMany: vi.fn() },
};

const create = (isModerator: boolean) =>
	createUploadLinks(tx as never, {
		userId: 'user',
		isModerator,
		files: [{ hash: 'new', contentLength: 1 }],
	});

beforeEach(() => {
	vi.clearAllMocks();
	env.UPLOAD_MAX_FILES_PER_HOUR = '2';
	tx.uploadLink.findMany.mockResolvedValue(
		['a', 'b'].map((hash) => ({ hash, contentLength: 1n, createdTimestamp: new Date() }))
	);
});

test('someone over a limit gets no link', async () => {
	await expect(create(false)).rejects.toMatchObject({ code: UPLOAD_LIMIT });
	expect(tx.uploadLink.createMany).not.toHaveBeenCalled();
});

test('the limits are settings', async () => {
	env.UPLOAD_MAX_FILES_PER_HOUR = '3';

	await create(false);

	expect(tx.uploadLink.createMany).toHaveBeenCalledOnce();
});

test('a moderator has no limits, but their links are kept for the cleanup', async () => {
	await create(true);

	expect(tx.uploadLink.findMany).not.toHaveBeenCalled();
	expect(tx.uploadLink.createMany).toHaveBeenCalledExactlyOnceWith({
		data: [expect.objectContaining({ userId: 'user', hash: 'new', contentLength: 1 })],
	});
});
