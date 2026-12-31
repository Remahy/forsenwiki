import { beforeEach, expect, test, vi } from 'vitest';
import { $createParagraphNode, $createTextNode, $getRoot, type LexicalNode } from 'lexical';
import { $getBlockId, buildEditorFromExtensions } from '@lexical/extension';
import { HeadlessExtension } from '@lexical/headless';

import { articleExtension } from '../config/article';
import { $createALinkNode } from '#lib/lexical/custom.js';
import { EDITOR_IS_EDITABLE } from '#lib/constants/constants.js';
import { checkMissingArticleLinks } from './missingArticleLinks.server';

const deleted = vi.hoisted(() => new Set<string>());

vi.mock('#lib/db/post/read.js', () => ({
	readMissingYPostIds: vi.fn(async (ids: string[]) => ids.filter((id) => deleted.has(id))),
}));

const contents = vi.hoisted(() => new Set<string>());

vi.mock('#lib/db/content/description.js', () => ({
	createContentDescriptions: vi.fn(async (ids: string[]) => ids.filter((id) => contents.has(id))),
}));

const internal = (id: string) =>
	$createALinkNode(`/w/${id}`, {}, true, id).append($createTextNode(id));

const setup = () => {
	const editor = buildEditorFromExtensions(
		HeadlessExtension,
		articleExtension(null, EDITOR_IS_EDITABLE, null)
	);

	const blocks: Record<string, LexicalNode> = {};
	editor.update(
		() => {
			blocks.first = $createParagraphNode().append(
				internal('forsen'),
				$createTextNode(' and '),
				internal('gone')
			);
			blocks.second = $createParagraphNode().append(internal('gone'), $createTextNode(' again'));
			blocks.third = $createParagraphNode().append(internal('also-gone'));

			$getRoot().clear().append(blocks.first, blocks.second, blocks.third);
		},
		{ discrete: true }
	);

	const ids = editor.read(() =>
		Object.fromEntries(
			Object.entries(blocks).map(([name, node]) => [name, $getBlockId(node.getLatest())])
		)
	);

	return { editor, ids };
};

beforeEach(() => {
	deleted.clear();
	contents.clear();
});

test('links whose articles all exist pass', async () => {
	const { editor } = setup();

	await expect(checkMissingArticleLinks(editor, undefined)).resolves.toEqual([]);
});

test('links to articles that no longer exist refuse the save, with their blocks and articles', async () => {
	deleted.add('gone');
	const { editor, ids } = setup();

	const refused = await checkMissingArticleLinks(editor, undefined).catch((err) => err);

	expect(refused).toMatchObject({
		status: 409,
		body: {
			message:
				'2 links point to articles that no longer exist. Remove them or link them to other articles, or submit again to save anyway.',
			missingArticleIds: ['gone'],
		},
	});
	expect(refused.body.blocks).toEqual([
		{ id: ids.first, label: 'link' },
		{ id: ids.second, label: 'link' },
	]);
});

test('missing articles the writer was shown are kept and returned, a newly missing one is warned about again', async () => {
	deleted.add('gone');
	const { editor } = setup();

	await expect(checkMissingArticleLinks(editor, ['gone'])).resolves.toEqual(['gone']);

	deleted.add('also-gone');

	await expect(checkMissingArticleLinks(editor, ['gone'])).rejects.toMatchObject({
		status: 409,
		body: { missingArticleIds: ['gone', 'also-gone'] },
	});
});

test('a link to content without a description gives it one, and is not missing', async () => {
	deleted.add('gone');
	contents.add('gone');
	const { editor } = setup();

	await expect(checkMissingArticleLinks(editor, undefined)).resolves.toEqual([]);
});
