import { expect, test, vi } from 'vitest';

import { UNCONFIRMED_UPLOAD } from '#lib/db/content/unconfirmed.js';
import { GET } from './+server';

const findUnique = vi.hoisted(() => vi.fn());

vi.mock('#lib/prisma.server.js', () => ({ default: { content: { findUnique } } }));

const request = (isModerator: boolean) =>
	GET({ params: { hash: 'a'.repeat(64) }, locals: { isModerator } } as never);

test('serializes content with a BigInt content length', async () => {
	findUnique.mockResolvedValueOnce({
		id: 'id',
		name: 'forsen.png',
		contentLength: 118346n,
		metadata: { width: 1 },
	});

	const res = await request(false);

	expect(res.status).toBe(200);
	expect(await res.json()).toEqual({
		id: 'id',
		name: 'forsen.png',
		contentLength: { $bigint: '118346' },
		metadata: {},
	});
});

test('an unfinished upload does not exist yet', async () => {
	findUnique.mockResolvedValueOnce(null);

	await expect(request(false)).rejects.toMatchObject({ status: 404 });
	expect(findUnique).toHaveBeenLastCalledWith({
		where: { hash: 'a'.repeat(64), NOT: UNCONFIRMED_UPLOAD },
	});
});
