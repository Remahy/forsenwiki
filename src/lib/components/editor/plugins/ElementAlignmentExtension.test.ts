import { afterEach, expect, test } from 'vitest';
import {
	$createNodeSelection as createNodeSelection,
	$createParagraphNode as createParagraphNode,
	$createTextNode as createTextNode,
	$getRoot as getRoot,
	$setSelection as setSelection,
	FORMAT_ELEMENT_COMMAND,
} from 'lexical';
import { buildEditorFromExtensions, type LexicalEditorWithDispose } from '@lexical/extension';

import { articleExtension } from '../config/article';
import { $createVideoEmbedNode as createVideoEmbedNode } from './VideoEmbed/VideoEmbed';
import { ElementAlignmentExtension } from './ElementAlignmentExtension';

const editors: LexicalEditorWithDispose[] = [];

afterEach(() => {
	editors.splice(0).forEach((editor) => editor.dispose());
});

const setup = () => {
	const editor = buildEditorFromExtensions(
		articleExtension(null, true, null),
		ElementAlignmentExtension
	);
	editors.push(editor);
	return editor;
};

test('aligns a node-selected video embed, not the root', () => {
	const editor = setup();

	editor.update(
		() => {
			const video = createVideoEmbedNode();
			getRoot().append(createParagraphNode().append(createTextNode('hello')), video);
			const selection = createNodeSelection();
			selection.add(video.getKey());
			setSelection(selection);
		},
		{ discrete: true }
	);

	editor.update(() => editor.dispatchCommand(FORMAT_ELEMENT_COMMAND, 'right'), { discrete: true });

	const { root } = editor.getEditorState().toJSON();
	expect(root.format).toBe('');
	expect(root.children.map((child) => child.format)).toEqual(['', 'right']);
});

test('aligns the paragraphs of a range selection', () => {
	const editor = setup();

	editor.update(
		() => {
			getRoot().append(createParagraphNode().append(createTextNode('hello')));
			getRoot().getFirstChildOrThrow().selectEnd();
		},
		{ discrete: true }
	);

	editor.update(() => editor.dispatchCommand(FORMAT_ELEMENT_COMMAND, 'center'), {
		discrete: true,
	});

	expect(editor.getEditorState().toJSON().root.children[0].format).toBe('center');
});
