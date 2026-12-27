import { beforeEach, expect, test, vi } from 'vitest';
import { subHours } from 'date-fns';

import { deleteByKey } from '$lib/s3/index.server';
import { pruneUploadLinks } from './prune';

type Link = { hash: string; createdTimestamp: Date };

const db = vi.hoisted(() => ({ links: [] as Link[], contents: [] as string[] }));

vi.mock('$lib/prisma.server', () => ({
	default: {
		uploadLink: {
			groupBy: async ({ having }: { having: { createdTimestamp: { _max: { lt: Date } } } }) =>
				[...new Set(db.links.map(({ hash }) => hash))]
					.filter((hash) =>
						db.links
							.filter((link) => link.hash === hash)
							.every((link) => link.createdTimestamp < having.createdTimestamp._max.lt)
					)
					.map((hash) => ({ hash })),
			deleteMany: async ({
				where,
			}: {
				where: { createdTimestamp: { lt: Date }; hash: { notIn: string[] } };
			}) => {
				db.links = db.links.filter(
					({ hash, createdTimestamp }) =>
						createdTimestamp >= where.createdTimestamp.lt || where.hash.notIn.includes(hash)
				);
			},
		},
		content: {
			findUnique: async ({ where }: { where: { hash: string } }) =>
				db.contents.includes(where.hash) ? { id: where.hash } : null,
		},
	},
}));
vi.mock('$lib/s3/index.server', () => ({ deleteByKey: vi.fn() }));

const NOW = new Date('2026-12-27T12:00:00Z');
const link = (hash: string, hoursAgo: number) => ({
	hash,
	createdTimestamp: subHours(NOW, hoursAgo),
});

beforeEach(() => {
	db.links = [];
	db.contents = [];
	vi.mocked(deleteByKey).mockReset();
});

test('a file whose content was deleted is deleted once its last link has expired', async () => {
	db.links = [link('orphan', 2), link('used', 2), link('tried-again', 5), link('tried-again', 0.5)];
	db.contents = ['used'];

	expect(await pruneUploadLinks(NOW)).toBe(1);
	expect(deleteByKey).toHaveBeenCalledExactlyOnceWith('orphan');
	expect(db.links).toHaveLength(4);
});

test('links are forgotten after two days, unless their file could not be deleted', async () => {
	db.links = [link('used', 49), link('orphan', 49), link('stuck', 49), link('recent', 47)];
	db.contents = ['used', 'recent'];
	vi.mocked(deleteByKey).mockImplementation(async (hash) => {
		if (hash === 'stuck') {
			throw new Error('storage is down');
		}

		return {} as never;
	});
	vi.spyOn(console, 'warn').mockImplementation(() => {});

	expect(await pruneUploadLinks(NOW)).toBe(1);
	expect(db.links.map(({ hash }) => hash)).toEqual(['stuck', 'recent']);
});
