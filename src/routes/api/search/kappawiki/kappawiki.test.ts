import { beforeEach, expect, test, vi } from 'vitest';

import { GET } from './+server';

const search = vi.hoisted(() => vi.fn());
const storage = vi.hoisted(() => ({ search: search as typeof search | null }));

vi.mock('#lib/prisma.server.js', () => ({
	default: { blockedFile: { findMany: async () => [{ hash: 'blocked', reason: 'Spam' }] } },
}));
vi.mock('#lib/s3/storage.server.js', () => ({ storage }));

const FILE = {
	hash: 'hash',
	name: 'forsenE',
	type: 'image',
	contentType: 'image/png',
	isNSFW: true,
	createdAt: '2026-12-30T10:00:00.000Z',
	wikis: ['nymn.kappa.wiki'],
};

const get = (params = '', userId: string | null = 'user') =>
	GET({
		url: new URL(`https://forsen.wiki/api/search/kappawiki?${params}`),
		locals: { auth: async () => (userId ? { user: { id: userId } } : null) },
	} as never);

beforeEach(() => {
	storage.search = search;
	search.mockReset().mockResolvedValue({ files: [], next: null });
	vi.spyOn(console, 'warn').mockImplementation(() => {});
});

test('a file looks like any other search result, and says which wikis have it', async () => {
	search.mockResolvedValue({ files: [FILE], next: 'cursor' });

	expect(await (await get()).json()).toEqual({
		results: [
			{
				id: 'hash',
				type: 'content',
				fileType: 'image',
				contentType: 'image/png',
				createdTimestamp: '2026-12-30T10:00:00.000Z',
				rawTitle: 'forsenE',
				title: 'hash',
				isNSFW: true,
				wikis: ['nymn.kappa.wiki'],
			},
		],
		next: 'cursor',
	});
});

test('files that are blocked here are left out', async () => {
	search.mockResolvedValue({ files: [{ ...FILE, hash: 'blocked' }, FILE], next: null });

	const { results } = await (await get()).json();
	expect(results).toMatchObject([{ id: 'hash' }]);
});

test('the best match cannot be asked for, so the newest come first', async () => {
	await get('query=forsen&contenttype=image&contenttype=link&order=relevance&after=cursor');
	expect(search).toHaveBeenLastCalledWith({
		query: 'forsen',
		types: ['image'],
		order: 'newest',
		after: 'cursor',
	});

	await get('order=asc');
	expect(search).toHaveBeenLastCalledWith({ query: '', types: [], order: 'oldest', after: null });
});

test('only people who are logged in can search other wikis, if there are any', async () => {
	await expect(get('', null)).rejects.toMatchObject({ status: 401 });

	storage.search = null;
	await expect(get()).rejects.toMatchObject({ status: 404 });
	expect(search).not.toHaveBeenCalled();
});

test('a failed search says so', async () => {
	search.mockRejectedValue(new Error('down'));

	await expect(get()).rejects.toMatchObject({ status: 503 });
});
