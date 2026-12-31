import { beforeEach, expect, test, vi } from 'vitest';
import { uint8ArrayToBase64 } from 'uint8array-extras';

import { readYPostByTitle, readYPostUpdatesByTitle } from '#lib/db/post/read.js';
import { updateToHTML } from '#lib/lexical/updateToHTML.js';
import { seedState } from '#lib/y/headless.js';
import { LEXICAL_Y, YJS13 } from '#lib/y/rows.js';
import { $write, config, edited, legacyEdit, read } from '#lib/yjs/legacy.fixtures.ts';
import { load as loadEditPage } from '../../../../w/[title]/edit/+page.server';
import { _getYPostByTitle, _getYPostHTML } from './+server';
import prisma from '#lib/prisma.server.js';
import { createContentDescriptions } from '#lib/db/content/description.js';

vi.mock('#lib/db/post/read.js', () => ({
	readYPostByTitle: vi.fn(async () => null),
	readYPostUpdatesByTitle: vi.fn(),
	readYPostsByIds: vi.fn(),
}));
vi.mock('#lib/db/post/html.js', () => ({ upsertHTML: vi.fn() }));
vi.mock('#lib/lexical/updateToHTML.js', () => ({
	updateToHTML: vi.fn(async () => ({ html: '<p>rendered</p>', text: 'rendered', image: null })),
}));
vi.mock('#lib/prisma.server.js', () => ({
	default: {
		content: { findUnique: vi.fn(async () => ({ id: 'upload', name: 'forsen.png' })) },
		yPost: { createMany: vi.fn() },
	},
}));
vi.mock('#lib/db/content/description.js', async (original) => ({
	...(await original<typeof import('#lib/db/content/description.js')>()),
	createContentDescriptions: vi.fn(),
}));
vi.mock('#lib/worker/initialUpdate/index.js', () => ({ default: vi.fn(async () => 'template') }));

const firstRow = legacyEdit($write('stored before the migration'));
const legacy = legacyEdit($write('also stored before the migration'), firstRow);
// What the conversion wrote: the content of the Yjs 13 rows.
const seed = seedState(config(), () => {
	$write('stored before the migration')();
	$write('also stored before the migration')();
});
const current = await edited(seed, $write('written since'));

const row = (format: string, update: Uint8Array | null) => ({
	format,
	content: update ? uint8ArrayToBase64(update) : '',
	metadata: { userId: 'author' },
});

const legacyRows = [row(YJS13, firstRow), row(YJS13, legacy)];

const stored = (postUpdates: ReturnType<typeof row>[]) =>
	vi.mocked(readYPostUpdatesByTitle).mockResolvedValue({
		id: 'post',
		title: 'article',
		rawTitle: 'Article',
		outRelations: [],
		postUpdates,
	} as never);

const editPage = () => loadEditPage({ params: { title: 'article' }, locals: {} } as never);

beforeEach(() => {
	vi.mocked(updateToHTML).mockClear();
});

test('an article opens for editing with its @lexical/y rows', async () => {
	stored([...legacyRows, row(LEXICAL_Y, seed)]);

	expect(await editPage()).toEqual(expect.objectContaining({ update: uint8ArrayToBase64(seed) }));
});

test('a converted article is read from its @lexical/y rows only', async () => {
	stored([...legacyRows, row(LEXICAL_Y, seed), row(LEXICAL_Y, current)]);

	const { update, originalAuthorId } = await _getYPostByTitle('article');

	expect(originalAuthorId).toBe('author');
	expect(read(new Uint8Array(Buffer.from(update as string, 'base64')))).toEqual([
		'stored before the migration',
		'also stored before the migration',
		'written since',
	]);

	await _getYPostHTML('article', true);

	expect(vi.mocked(updateToHTML).mock.calls[0]).toEqual([update, LEXICAL_Y, undefined]);
});

test('internal links are rendered with the current titles of the articles they link to', async () => {
	vi.mocked(readYPostUpdatesByTitle).mockResolvedValue({
		id: 'post',
		title: 'article',
		rawTitle: 'Article',
		outRelations: [
			{ isSystem: true, toPostId: 'article', toPost: { title: 'article' } },
			{ isSystem: false, toPostId: 'renamed', toPost: { title: 'new_title' } },
		],
		postUpdates: [row(LEXICAL_Y, seed)],
	} as never);

	await _getYPostHTML('article', true);

	expect(vi.mocked(updateToHTML).mock.calls[0][2]).toEqual({ renamed: 'new_title' });
});

test('a system post without content is neither refused nor rendered', async () => {
	stored([row(YJS13, null)]);

	expect(await _getYPostByTitle('article')).toMatchObject({ update: null });
	expect(await _getYPostHTML('article', true)).toMatchObject({ html: null });
	expect(updateToHTML).not.toHaveBeenCalled();
});

test('a missing article is a 404', async () => {
	vi.mocked(readYPostUpdatesByTitle).mockResolvedValue(null);

	await expect(_getYPostByTitle('article')).rejects.toBe(404);
});

test('the stored HTML is served without reading the rows', async () => {
	vi.mocked(readYPostByTitle).mockResolvedValueOnce({
		title: 'article',
		html: { content: '<p>stored</p>', text: 'stored', image: null },
	} as never);

	expect(await _getYPostHTML('article')).toMatchObject({ html: '<p>stored</p>' });
	expect(updateToHTML).not.toHaveBeenCalled();
});

test('a description that was linked to but never saved has no update, author or HTML', async () => {
	stored([]);

	await expect(_getYPostByTitle('content:upload')).resolves.toMatchObject({
		update: null,
		originalAuthorId: null,
	});
	await expect(_getYPostHTML('content:upload')).resolves.toMatchObject({ html: null });
});

test('opening the editor for content without a description does not create one', async () => {
	vi.mocked(readYPostUpdatesByTitle).mockResolvedValueOnce(null);

	const page = await loadEditPage({ params: { title: 'content:upload' }, locals: {} } as never);

	expect(page).toMatchObject({
		type: 'content',
		post: { id: 'upload', title: 'content:upload', rawTitle: 'forsen.png' },
		update: null,
		initialUpdate: 'template',
	});
	expect(createContentDescriptions).not.toHaveBeenCalled();
	expect(prisma.yPost.createMany).not.toHaveBeenCalled();
});
