import { beforeEach, expect, test, vi } from 'vitest';

import {
	articleMatches,
	editorMatches,
	getArticleRanks,
	rowsAfter,
} from '#lib/db/search/conditions.js';
import { _getSearch, _parseSearchParamsForSearch } from './+server';

const articles = vi.hoisted(() => [] as unknown[]);

const contents = vi.hoisted(() => [] as unknown[]);

const calls = vi.hoisted(() => [] as Array<{ model: string; args: Record<string, any> }>);

const answer = vi.hoisted(() => ({
	rows: null as null | ((model: string, args: Record<string, any>) => unknown[]),
}));

vi.mock('#lib/prisma.server.js', () => {
	const model = (name: string, rows: unknown[]) => ({
		findMany: async (args: Record<string, unknown>) => {
			calls.push({ model: name, args });

			return answer.rows ? answer.rows(name, args) : rows;
		},
	});

	return { default: { yPost: model('yPost', articles), content: model('content', contents) } };
});

const article = (id: string, time: number) => ({
	id,
	rawTitle: id,
	title: id,
	html: null,
	outRelations: [] as unknown[],
	createdTimestamp: new Date(time),
});

const content = (id: string, time: number) => ({
	id,
	type: 'image',
	name: id,
	hash: id,
	createdTimestamp: new Date(time),
	description: null as unknown,
});

beforeEach(() => {
	answer.rows = null;
	calls.length = 0;
	articles.length = 0;
	contents.length = 0;
});

test('every type continues after the last result, ordered by time and then id', async () => {
	const after = { createdTimestamp: new Date(1000), id: 'last' };

	await _getSearch('', [], { orderBy: 'desc', contentTypes: [], after });

	expect(calls.map(({ model }) => model)).toEqual(['yPost', 'content']);
	for (const { args } of calls) {
		expect(args).toMatchObject({
			orderBy: [{ createdTimestamp: 'desc' }, { id: 'desc' }],
			take: 50,
		});
		expect(args.skip).toBeUndefined();
		expect(args.where.AND).toContainEqual(rowsAfter('desc', after));
	}
});

test('all types make one page, newest first across articles and content', async () => {
	for (let index = 0; index < 50; index++) {
		articles.push(article(`article${index}`, 2 * index));
		contents.push(content(`content${index}`, 2 * index + 1));
	}
	articles.reverse();
	contents.reverse();

	const { results } = await _getSearch('', [], { orderBy: 'desc', contentTypes: [] });

	expect(results).toHaveLength(50);
	expect(results.map(({ createdTimestamp }) => createdTimestamp.getTime())).toEqual(
		Array.from({ length: 50 }, (_, index) => 99 - index)
	);
	expect(results[0]).toMatchObject({ id: 'content49', type: 'content' });
	expect(results[1]).toMatchObject({ id: 'article49' });
});

test('ties in time are broken by id, the same way the database pages them', async () => {
	articles.push(article('b', 0));
	contents.push(content('a', 0), content('c', 0));

	const { results } = await _getSearch('', [], { orderBy: 'asc', contentTypes: [] });

	expect(results.map(({ id }) => id)).toEqual(['a', 'b', 'c']);
});

test('articles found by title or by editor are one query, so one cannot come twice', async () => {
	await _getSearch('forsen', ['article'], { orderBy: 'desc', contentTypes: [] });

	expect(calls.map(({ model }) => model)).toEqual(['yPost']);
	expect(calls[0].args.where.AND).toContainEqual({
		OR: [articleMatches('forsen'), editorMatches('forsen')],
	});
});

test('content used by the articles found by title is found too', async () => {
	await _getSearch('forsen', [], { orderBy: 'desc', contentTypes: ['image'] });

	const contentSearch = calls.find(({ model }) => model === 'content');

	expect(contentSearch?.args.where.AND).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				OR: expect.arrayContaining([{ usedIn: { some: { post: articleMatches('forsen') } } }]),
			}),
			{ type: { in: ['image'] } },
		])
	);
});

test('listing everything does not look up where content is used', async () => {
	await _getSearch('', ['content'], { orderBy: 'desc', contentTypes: [] });

	expect(calls[0].args.include).not.toHaveProperty('usedIn');
	expect(calls[0].args.include).not.toHaveProperty('_count');
});

test('content found through articles says which, a few by name and how many', async () => {
	contents.push(
		{
			...content('image', 0),
			name: 'forsen.png',
			usedIn: [
				{ post: { title: 'forsen', rawTitle: 'Forsen' } },
				{ post: { title: 'forsen_games', rawTitle: 'Forsen Games' } },
			],
			_count: { usedIn: 5 },
		},
		{ ...content('named', 0), name: 'forsen2.png', usedIn: [], _count: { usedIn: 0 } }
	);

	const { results } = await _getSearch('forsen', ['content'], {
		orderBy: 'desc',
		contentTypes: [],
	});

	expect(results.map(({ id, usedIn }) => ({ id, usedIn }))).toEqual([
		{ id: 'named', usedIn: undefined },
		{
			id: 'image',
			usedIn: {
				articles: [
					{ title: 'forsen', rawTitle: 'Forsen' },
					{ title: 'forsen_games', rawTitle: 'Forsen Games' },
				],
				total: 5,
			},
		},
	]);
});

test('article searches leave descriptions out, and description searches find only them', async () => {
	await _getSearch('', ['article'], { orderBy: 'desc', contentTypes: [] });
	await _getSearch('', ['description'], { orderBy: 'desc', contentTypes: [] });

	expect(calls.map(({ args }) => args.where.AND[0])).toEqual([
		{ OR: [{ contentId: null }] },
		{ OR: [{ contentId: { not: null } }] },
	]);
});

test('searching every type leaves descriptions out', async () => {
	await _getSearch('', [], { orderBy: 'desc', contentTypes: [] });

	expect(calls[0].args.where.AND[0]).toEqual({ OR: [{ contentId: null }] });
});

test('descriptions are marked so they link to their content', async () => {
	articles.push(article('content:upload', 1), article('forsen', 0));

	const { results } = await _getSearch('', ['article', 'description'], {
		orderBy: 'desc',
		contentTypes: [],
	});

	expect(results).toMatchObject([{ id: 'content:upload', type: 'description' }, { id: 'forsen' }]);
	expect(results[1]).not.toHaveProperty('type');
});

test('NSFW results are marked, and NSFW posts leave out their text and image', async () => {
	articles.push(
		{
			...article('nsfw', 1),
			html: { content: '<p>lewd</p>', text: 'lewd', image: 'lewd.png' },
			outRelations: [{ toPostId: 'nsfw' }],
		},
		{ ...article('forsen', 0), html: { content: '<p>hi</p>', text: 'hi', image: null } }
	);
	contents.push({ ...content('upload', 2), description: { outRelations: [{ toPostId: 'nsfw' }] } });

	const { results } = await _getSearch('', [], { orderBy: 'desc', contentTypes: [] });

	expect(results).toMatchObject([
		{ id: 'upload', type: 'content', isNSFW: true },
		{ id: 'nsfw', isNSFW: true, html: null },
		{ id: 'forsen', isNSFW: false, html: { text: 'hi' } },
	]);
	expect(results[1]).not.toHaveProperty('outRelations');
});

test('best match is the default, and puts exact titles first, then titles starting with the query', async () => {
	const ranks = getArticleRanks('forsen');
	answer.rows = (model, args) => {
		const rank = ranks.findIndex(
			(where) => JSON.stringify(where) === JSON.stringify(args.where.AND.at(-1))
		);

		return model === 'yPost' ? [article(`rank${rank}`, rank)] : [];
	};

	const { query, types, options } = _parseSearchParamsForSearch(
		new URL('http://localhost/api/search?query=forsen')
	);
	const { results } = await _getSearch(query, types, options);

	expect(options.orderBy).toBe('relevance');
	expect(results.map(({ id, rank }) => ({ id, rank }))).toEqual([
		{ id: 'rank0', rank: 0 },
		{ id: 'rank1', rank: 1 },
		{ id: 'rank2', rank: 2 },
	]);
	for (const { args } of calls) {
		expect(args.orderBy).toEqual([{ createdTimestamp: 'desc' }, { id: 'desc' }]);
	}
});

test('a ranked page continues inside the rank it ended in, and skips the ranks before it', async () => {
	const after = { rank: 1, createdTimestamp: new Date(1000), id: 'last' };

	await _getSearch('forsen', [], { orderBy: 'relevance', contentTypes: [], after });

	const [, prefix, rest] = getArticleRanks('forsen');
	const articleCalls = calls.filter(({ model }) => model === 'yPost');

	expect(calls).toHaveLength(4);
	expect(articleCalls.map(({ args }) => args.where.AND.at(-1))).toEqual([prefix, rest]);
	expect(articleCalls[0].args.where.AND).toContainEqual(rowsAfter('desc', after));
	expect(articleCalls[1].args.where.AND).not.toContainEqual(rowsAfter('desc', after));
});

test('a page ranked by match ends after a full page, across ranks', async () => {
	answer.rows = (model) =>
		model === 'yPost'
			? Array.from({ length: 50 }, (_, index) => article(`article${index}`, 50 - index))
			: [];

	const { results } = await _getSearch('forsen', [], { orderBy: 'relevance', contentTypes: [] });

	expect(results).toHaveLength(50);
	expect(results.every(({ rank }) => rank === 0)).toBe(true);
});

test('without a query, best match lists newest first and gives no rank', async () => {
	articles.push(article('old', 0), article('new', 1));

	const { results } = await _getSearch('', [], { orderBy: 'relevance', contentTypes: [] });

	expect(calls).toHaveLength(2);
	expect(results.map(({ id }) => id)).toEqual(['new', 'old']);
	expect(results[0]).not.toHaveProperty('rank');
});

test('the order can be newest or oldest first, and anything else is best match', () => {
	const orderOf = (order: string) =>
		_parseSearchParamsForSearch(new URL(`http://localhost/api/search?order=${order}`)).options
			.orderBy;

	expect(orderOf('desc')).toBe('desc');
	expect(orderOf('ASC')).toBe('asc');
	expect(orderOf('relevance')).toBe('relevance');
	expect(orderOf('random')).toBe('relevance');
});
