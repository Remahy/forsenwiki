import { expect, test, vi } from 'vitest';

import { GET } from './+server';

const findUnique = vi.hoisted(() => vi.fn());

vi.mock('#lib/prisma.server.js', () => ({ default: { content: { findUnique } } }));
vi.mock('#lib/s3/storage.server.js', () => ({ storage: null }));
vi.mock('#lib/db/activity/emit.js', () => ({ emitActivity: vi.fn() }));

const read = (id: string) => GET({ params: { id } } as never);

test('returns only the id and name', async () => {
	findUnique.mockResolvedValueOnce({ id: 'content1', name: 'forsen.png' });

	const res = await read('content1');

	expect(findUnique).toHaveBeenCalledWith({
		where: { id: 'content1' },
		select: { id: true, name: true },
	});
	expect(await res.json()).toEqual({ id: 'content1', name: 'forsen.png' });
});

test('unknown content is a 404', async () => {
	findUnique.mockResolvedValueOnce(null);

	await expect(read('missing')).rejects.toMatchObject({ status: 404 });
});
