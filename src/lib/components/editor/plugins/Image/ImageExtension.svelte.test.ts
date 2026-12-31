import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { get } from 'svelte/store';
import {
	$getRoot as getRoot,
	$isElementNode as isElementNode,
	$createParagraphNode as createParagraphNode,
	PASTE_COMMAND,
} from 'lexical';
import { buildEditorFromExtensions, type LexicalEditorWithDispose } from '@lexical/extension';
import { DRAG_DROP_PASTE } from '@lexical/rich-text';

import { modal } from '#lib/stores/modal.js';
import EditImageModal from '#lib/components/editor/toolbar/Image/EditImageModal.svelte';
import { articleExtension } from '../../config/article';
import { handleNewImage } from '../../utils/handleNewImage';
import { saveContent } from '#lib/utils/indexedDb/content.js';
import { $isImageNode as isImageNode } from './Image';
import { ImageExtension, INSERT_IMAGE_COMMAND } from './ImageExtension';

vi.mock('../../utils/handleNewImage', () => ({ handleNewImage: vi.fn() }));
vi.mock('#lib/s3/pageLimits.js', async () => {
	const { LIMITS } = await import('#lib/s3/limits.server.js');
	return { getPageLimits: () => LIMITS };
});
vi.mock('#lib/utils/indexedDb/content.js', () => ({ saveContent: vi.fn() }));

class ClipboardEvent extends Event {
	clipboardData: Pick<DataTransfer, 'types' | 'files' | 'getData'>;

	constructor(data: Record<string, string>, files: File[]) {
		super('paste', { cancelable: true });
		this.clipboardData = {
			types: [...Object.keys(data), ...(files.length ? ['Files'] : [])],
			files: files as unknown as FileList,
			getData: (type) => data[type] ?? '',
		};
	}
}

beforeEach(() => {
	vi.stubGlobal('ClipboardEvent', ClipboardEvent);
	vi.stubGlobal('DragEvent', class DragEvent extends Event {});
	vi.mocked(handleNewImage).mockImplementation(async (file) => ({
		linkType: 'external',
		file,
		name: file.name,
		src: 'data:',
		hash: `hash-${file.name}`,
		width: 1,
		height: 1,
	}));
});

const editors: LexicalEditorWithDispose[] = [];

afterEach(() => {
	editors.splice(0).forEach((editor) => editor.dispose());
	modal.set(undefined as never);
	vi.unstubAllGlobals();
	vi.clearAllMocks();
});

const setup = () => {
	const editor = buildEditorFromExtensions(articleExtension(null, true, null), {
		...ImageExtension,
		config: { articleId: 'article' },
	});
	editors.push(editor);
	return editor;
};

const setupWithCaret = () => {
	const editor = setup();
	editor.update(() => getRoot().append(createParagraphNode()).selectEnd(), { discrete: true });
	return editor;
};

const getImageSrcs = (editor: LexicalEditorWithDispose) =>
	editor.read(() =>
		getRoot()
			.getChildren()
			.flatMap((node) => (isElementNode(node) ? node.getChildren() : [node]))
			.filter(isImageNode)
			.map((node) => node.getSrc())
	);

const tree = (editor: LexicalEditorWithDispose) =>
	editor.read(() =>
		getRoot()
			.getChildren()
			.map((node) =>
				isElementNode(node)
					? `${node.getType()}(${node
							.getChildren()
							.map((child) => child.getType())
							.join(',')})`
					: node.getType()
			)
	);

test('inserting an image opens the dialog and the dialog inserts the image in a paragraph', () => {
	const editor = setup();

	editor.dispatchCommand(INSERT_IMAGE_COMMAND, { src: 'image.png', altText: 'alt' });

	const state = get(modal);
	expect(state).toMatchObject({ isOpen: true, component: EditImageModal, src: 'image.png' });

	(state.onSubmit as (data: unknown) => void)({ src: 'image.png', altText: 'alt' });

	expect(tree(editor)).toEqual(['paragraph(image)', 'paragraph()']);
});

test('dispose unregisters the commands', () => {
	const editor = setup();
	editor.dispose();

	editor.dispatchCommand(INSERT_IMAGE_COMMAND, { src: 'image.png' });

	expect(get(modal)).toBeUndefined();
});

const png = (name: string) => new File(['png'], name, { type: 'image/png' });

test('pasting a copied image uses the clipboard file, not the <img> URL', async () => {
	const editor = setupWithCaret();
	const event = new ClipboardEvent(
		{ 'text/html': '<meta charset="utf-8"><img src="https://example.com/a.png">' },
		[png('image.png')]
	);

	editor.dispatchCommand(PASTE_COMMAND, event as unknown as globalThis.ClipboardEvent);

	expect(event.defaultPrevented).toBe(true);
	await vi.waitFor(() => expect(getImageSrcs(editor)).toEqual(['hash-image.png']));
	expect(saveContent).toHaveBeenCalledWith('article', 'hash-image.png', expect.any(File));
});

test('pasting text with a rendered image (Word) keeps the HTML paste', () => {
	const editor = setupWithCaret();
	const event = new ClipboardEvent({ 'text/html': '<p>Some text</p>', 'text/plain': 'Some text' }, [
		png('render.png'),
	]);

	editor.dispatchCommand(PASTE_COMMAND, event as unknown as globalThis.ClipboardEvent);

	expect(handleNewImage).not.toHaveBeenCalled();
	expect(editor.read(() => getRoot().getTextContent())).toBe('Some text');
});

test('dropping image files inserts every image', async () => {
	const editor = setupWithCaret();

	editor.dispatchCommand(DRAG_DROP_PASTE, [
		png('a.png'),
		new File(['x'], 'notes.txt', { type: 'text/plain' }),
		png('b.png'),
	]);

	await vi.waitFor(() => expect(getImageSrcs(editor)).toEqual(['hash-a.png', 'hash-b.png']));
});
