import { expect, test } from 'vitest';

import { childrenWith, piecesOf, splitBlocks, type Chunk, type SerializedNode } from './pieces';

const text = (value: string, format = 0) =>
	({
		type: 'text',
		version: 1,
		text: value,
		format,
		detail: 0,
		mode: 'normal',
		style: '',
	}) as SerializedNode;
const br = () => ({ type: 'linebreak', version: 1 }) as SerializedNode;
const link = (value: string) =>
	({
		type: 'link',
		version: 1,
		url: 'https://example.com',
		children: [text(value)],
	}) as unknown as SerializedNode;
const block = (type: string, ...children: SerializedNode[]) =>
	({
		type,
		version: 1,
		format: '',
		indent: 0,
		direction: null,
		children,
	}) as unknown as SerializedNode;

const textOf = (nodes: SerializedNode[]): string =>
	nodes
		.map((node) =>
			node.type === 'linebreak'
				? '⏎'
				: node.children
					? textOf(node.children)
					: (node as unknown as { text: string }).text
		)
		.join('');

const pieces = (node: SerializedNode) => piecesOf(node).map(textOf);

/** A quote of lines, each split at line breaks as the editor writes it. */
const quote = (...lines: string[]) =>
	block(
		'quote',
		...lines.flatMap((line, index) => (index ? [br(), br(), text(line)] : [text(line)]))
	);

const conflicts = (chunks: Chunk[] | null) =>
	chunks
		?.filter((chunk) => chunk.conflict)
		.map((chunk) => ({
			base: textOf(chunk.base.flat()),
			yours: textOf(chunk.yours.flat()),
			theirs: textOf(chunk.theirs.flat()),
			merged: textOf(chunk.merged.flat()),
		}));

test('a block is split after each sentence and line break', () => {
	expect(pieces(quote('One. Two? Three!', '"Four." Five'))).toEqual([
		'One. ',
		'Two? ',
		'Three!⏎',
		'⏎',
		'"Four." ',
		'Five',
	]);
});

test('a sentence keeps its formatting and its links whole', () => {
	const paragraph = block(
		'paragraph',
		text('One '),
		text('bold', 1),
		text('. Two '),
		link('a. link'),
		text(' end.')
	);

	expect(pieces(paragraph)).toEqual(['One bold. ', 'Two a. link end.']);
	expect(
		piecesOf(paragraph)[0].map((node) => (node as unknown as { format: number }).format)
	).toEqual([0, 1, 0]);
});

test('each item of a list is a piece', () => {
	const list = block('list', block('listitem', text('A. B.')), block('listitem', text('C.')));

	expect(pieces(list)).toEqual(['A. B.', 'C.']);
});

test('sentences changed on different sides are no conflict', () => {
	const chunks = splitBlocks({
		base: quote('One. Two.', 'Three.'),
		yours: quote('One mine. Two.', 'Three.'),
		theirs: quote('One. Two.', 'Three theirs.'),
		merged: quote('One mine. Two.', 'Three theirs.'),
	});

	expect(conflicts(chunks)).toEqual([]);
});

test('only the sentence both sides changed is a conflict', () => {
	const chunks = splitBlocks({
		base: quote('One. Two. Three.'),
		yours: quote('One. Two mine. Three.'),
		theirs: quote('One. Two theirs. Three.'),
		merged: quote('One. Two theirsmine. Three.'),
	});

	expect(conflicts(chunks)).toEqual([
		{ base: 'Two. ', yours: 'Two mine. ', theirs: 'Two theirs. ', merged: 'Two theirsmine. ' },
	]);
});

test('a line one side deleted and the other changed is one conflict, with what the merge left of it', () => {
	const chunks = splitBlocks({
		base: quote('Kept.', 'Gone one. Gone two.', 'Last.'),
		yours: quote('Kept.', 'Last.'),
		theirs: quote('Kept.', 'Gone one. Gone changed.', 'Last.'),
		merged: quote('Kept.', 'changedLast.'),
	});

	expect(conflicts(chunks)).toEqual([
		{
			base: 'Gone one. Gone two.⏎⏎Last.',
			yours: 'Last.',
			theirs: 'Gone one. Gone changed.⏎⏎Last.',
			merged: 'changedLast.',
		},
	]);
});

test('choosing one chunk keeps the rest as merged', () => {
	const chunks = splitBlocks({
		base: quote('One. Two. Three.'),
		yours: quote('One mine. Two. Three mine.'),
		theirs: quote('One theirs. Two. Three theirs.'),
		merged: quote('One theirsmine. Two. Three theirsmine.'),
	})!;
	const [first] = chunks.filter((chunk) => chunk.conflict);

	expect(textOf(childrenWith(chunks, first.key, 'yours'))).toBe('One mine. Two. Three theirsmine.');
	expect(textOf(childrenWith(chunks, first.key, 'theirs'))).toBe(
		'One theirs. Two. Three theirsmine.'
	);
});

test('blocks that are gone, of another type, or changed beyond their content are compared whole', () => {
	const base = quote('One.');

	expect(splitBlocks({ base, yours: null, theirs: base, merged: base })).toBeNull();
	expect(
		splitBlocks({ base, yours: block('paragraph', text('One.')), theirs: base, merged: base })
	).toBeNull();
	expect(
		splitBlocks({
			base,
			yours: { ...quote('One.'), format: 'center' } as SerializedNode,
			theirs: { ...quote('One.'), format: 'right' } as SerializedNode,
			merged: base,
		})
	).toBeNull();
});
