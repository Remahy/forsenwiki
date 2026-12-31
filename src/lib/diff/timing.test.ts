import * as Y from '@y/y';
import { beforeAll, expect, test, vi } from 'vitest';
import { $createParagraphNode, $createTextNode, $getEditor, $getRoot } from 'lexical';
import { $createListItemNode, $createListNode } from '@lexical/list';
import { $createHeadingNode } from '@lexical/rich-text';
import { $createTableNodeWithDimensions } from '@lexical/table';
import { uint8ArrayToBase64 } from 'uint8array-extras';

import { articleExtension } from '#lib/components/editor/config/article.js';
import { EDITOR_IS_READONLY } from '#lib/constants/constants.js';
import { getSerializedBlockId } from '#lib/lexical/diff/helpers.js';
import { diffSplit } from '#lib/lexical/diff/split.js';
import type { SerializedNode, SerializedState } from '#lib/lexical/signature.js';
import { getYAndEditor, readState, seedState } from '#lib/y/headless.js';
import type { PageRow, StateRow } from './fakePrisma';
import { DIFF_BUDGET, PAGE_ROWS } from './constants';
import { diffPage, diffVersions, type VersionRow } from './index.server';

const stored = vi.hoisted(() => ({
	stateRows: new Map<string, StateRow>(),
	pageRows: new Map<string, PageRow>(),
	readVersion: vi.fn(),
}));

vi.mock('#lib/worker/toHTML/index.js', async () => {
	const worker = await import('../../../worker/toHTML/index.js');

	return {
		default: vi.fn(worker.toHTMLWorker),
		readVersion: stored.readVersion.mockImplementation(worker.readVersion),
		compareVersions: vi.fn(worker.compareVersions),
		renderRows: vi.fn(worker.renderRows),
	};
});

vi.mock('#lib/prisma.server.js', async () => ({
	default: (await import('./fakePrisma')).fakePrisma(stored),
}));
vi.mock('#lib/utils/version.js', () => ({ version: 'this-version' }));

const restarted = async (...stays: VersionRow[]) => {
	await vi.waitFor(() => {
		expect(stays.every(({ id }) => stored.stateRows.has(id))).toBe(true);
		expect(stays.length === 0 || stored.pageRows.has(`${stays[0].id}:${stays[1].id}:0`)).toBe(true);
	});

	vi.resetModules();

	return import('./index.server');
};

const BLOCKS = 1000;
const WORDS = ['version', 'article', 'paragraph', 'history', 'editor', 'change', 'block', 'text'];

const article = () => articleExtension(null, EDITOR_IS_READONLY, null);

const sentence = (seed: number, words = 40) =>
	Array.from({ length: words }, (_, index) => WORDS[(seed * 7 + index * 3) % WORDS.length]).join(
		' '
	);

const $bigArticle = (blocks = BLOCKS) => {
	const root = $getRoot();

	for (let index = 0; index < blocks; index++) {
		if (index % 25 === 0) {
			root.append($createHeadingNode('h2').append($createTextNode(`Section ${index}`)));
		} else if (index % 25 === 10) {
			root.append(
				$createListNode('bullet').append(
					...[0, 1, 2].map((item) =>
						$createListItemNode().append($createTextNode(sentence(index + item, 8)))
					)
				)
			);
		} else if (index % 100 === 50) {
			root.append($createTableNodeWithDimensions(3, 3, false));
		} else {
			const bold = $createTextNode(sentence(index, 5));
			bold.toggleFormat('bold');
			root.append($createParagraphNode().append($createTextNode(`${sentence(index)} `), bold));
		}
	}
};

const $json = () => $getEditor().getEditorState().toJSON() as unknown as SerializedState;

const timed = async <T>(run: () => T | Promise<T>) => {
	const started = performance.now();
	const result = await run();

	return { result, ms: performance.now() - started };
};

const reworded = (state: SerializedState): SerializedState => {
	const reword = (node: SerializedNode): SerializedNode => ({
		...node,
		...('text' in node ? { text: `${node.text} reworded` } : {}),
		...(node.children ? { children: node.children.map(reword) } : {}),
	});

	return { root: { ...state.root, children: state.root.children.map(reword) } };
};

const tenfold = (state: SerializedState): SerializedState => ({
	root: {
		...state.root,
		children: Array.from({ length: 10 }, (_, copy) =>
			state.root.children.map((block) => ({
				...block,
				$: { ...block.$, blockId: `${getSerializedBlockId(block)}-${copy}` },
			}))
		).flat(),
	},
});

let nextId = 0;

const row = (update: Uint8Array, userId: string, at: number): VersionRow => ({
	id: `timing-row-${nextId++}`,
	content: uint8ArrayToBase64(update),
	createdTimestamp: new Date(at),
	metadata: { userId },
});

const edit = async (rows: VersionRow[], userId: string, $edit: () => void) => {
	const current = Y.mergeUpdatesV2(
		rows.map(({ content }) => Uint8Array.from(Buffer.from(content, 'base64')))
	);
	const opened = getYAndEditor(article(), current);

	opened.editor.update($edit, { discrete: true });

	const v2Update = await opened.encodeV2();
	const update = Y.diffUpdateV2(v2Update, Y.encodeStateVectorFromUpdateV2(current));

	opened.dispose();

	return [...rows, row(update, userId, (rows.length + 1) * 1000)];
};

let rows: VersionRow[];
let older: SerializedState;
let newer: SerializedState;

beforeAll(async () => {
	const seed = seedState(article(), () => $bigArticle());

	rows = [row(seed, 'alice', 1000)];
	rows = await edit(rows, 'bob', () => {
		const blocks = $getRoot().getChildren() as any[];
		blocks[1].getFirstChild().setTextContent('An edited paragraph near the start.');
		blocks[500].remove();
		blocks[900].insertAfter($createParagraphNode().append($createTextNode('An added paragraph.')));
	});
	rows = await edit(rows, 'carol', () => {
		const blocks = $getRoot().getChildren() as any[];
		blocks[300].getFirstChild().setTextContent('Another edited paragraph.');
	});

	older = readState(article(), Uint8Array.from(Buffer.from(rows[0].content, 'base64')), $json);
	newer = reworded(older);
}, 120_000);

const COMPARE_BUDGET = 2500;
const CACHED_BUDGET = 1000;

const report = (what: string, ms: number, budget?: number) => {
	const line = `${what}: ${Math.round(ms)} ms`;

	if (budget !== undefined && ms > budget) {
		console.warn(`OVER BUDGET (${budget} ms) ${line}`);
	} else {
		console.info(line);
	}
};

test('the article is as big as meant', () => {
	expect(older.root.children).toHaveLength(BLOCKS);
});

test('comparing a big article of which every text changed', async () => {
	const { result, ms } = await timed(() => diffSplit(older, newer));

	report('1,000 blocks, every text changed', ms, COMPARE_BUDGET);
	expect(result.rows).toHaveLength(BLOCKS);
});

test('loading a comparison of a big article, the first time and again', async () => {
	const first = await timed(() => diffVersions(rows, 0, 2));
	const again = await timed(() => diffVersions(rows, 0, 2));
	const adjacent = await timed(() => diffVersions(rows, 1, 2));

	report('1,000 blocks, comparison loaded the first time', first.ms, DIFF_BUDGET);
	report('1,000 blocks, comparison loaded again', again.ms, CACHED_BUDGET);
	report('1,000 blocks, adjacent versions loaded from the cache', adjacent.ms, CACHED_BUDGET);

	expect(first.result.changes).toHaveLength(4);
	expect(first.result.isAttributed).toBe(true);
	expect(again.result.changes).toEqual(first.result.changes);
	expect(adjacent.result.changes).toHaveLength(1);
});

test('comparing an article ten times as big with one block removed', async () => {
	const big = tenfold(older);
	const { result, ms } = await timed(() =>
		diffSplit(big, { root: { children: big.root.children.slice(1) } })
	);

	report('10,000 blocks, one block removed', ms);
	expect(result.rows).toHaveLength(1);
	expect(result.isPartial).toBe(false);
});

test('comparing an article ten times as big of which every text changed', async () => {
	const { result, ms } = await timed(() => diffSplit(tenfold(older), tenfold(newer)));

	report(`10,000 blocks, every text changed (cut short: ${result.isPartial})`, ms);
	expect(result.rows).toHaveLength(BLOCKS * 10);
});

const fourthChanged = (state: SerializedState, changed: SerializedState): SerializedState => ({
	root: {
		...state.root,
		children: state.root.children.map((block, index) =>
			index % 4 === 0 ? changed.root.children[index] : block
		),
	},
});

const withoutIds = (state: SerializedState): SerializedState => ({
	root: { ...state.root, children: state.root.children.map(({ $: _state, ...block }) => block) },
});

test('comparing an article ten times as big of which every fourth block changed', async () => {
	const big = tenfold(older);
	const { result, ms } = await timed(() => diffSplit(big, fourthChanged(big, tenfold(newer))));

	report(
		`10,000 blocks, every fourth changed (cut short: ${result.isPartial})`,
		ms,
		COMPARE_BUDGET
	);
	expect(result.isPartial).toBe(false);
	expect(result.rows).toHaveLength((BLOCKS * 10) / 4);
});

test('a comparison that is cut short leaves the unchanged blocks out', async () => {
	const big = withoutIds(tenfold(older));
	const partly = fourthChanged(big, withoutIds(tenfold(newer)));

	const { result, ms } = await timed(() => diffSplit(big, partly));

	report(`10,000 blocks without ids, every fourth changed (cut short: ${result.isPartial})`, ms);
	expect(result.isPartial).toBe(true);
	expect(result.rows).toHaveLength((BLOCKS * 10) / 4);
});

test(
	'loading a comparison of an article ten times as big, the first time and again',
	{ timeout: 120_000 },
	async () => {
		let huge = [
			row(
				seedState(article(), () => $bigArticle(BLOCKS * 10)),
				'alice',
				1000
			),
		];

		huge = await edit(huge, 'bob', () => {
			const blocks = $getRoot().getChildren() as any[];
			blocks[1].getFirstChild().setTextContent('An edited paragraph near the start.');
			blocks[5000].remove();
		});

		// New ids, so nothing is cached.
		const live = huge.map((version) => ({ ...version, id: `live-${version.id}` }));

		const first = await timed(() => diffVersions(huge, 0, 1));
		const again = await timed(() => diffVersions(huge, 0, 1));
		const stored = await timed(() => diffVersions(live, 0, 1, { article: first.result.article }));

		report('10,000 blocks, comparison loaded the first time', first.ms);
		report('10,000 blocks, comparison loaded again', again.ms);
		report('10,000 blocks, live version loaded the first time with its stored HTML', stored.ms);

		expect(first.result.changes).toHaveLength(2);
		expect(again.result.changes).toEqual(first.result.changes);
		expect(stored.result.changes).toEqual(first.result.changes);
		expect(first.result.isAttributed).toBe(true);

		const later = await edit(huge, 'carol', () => {
			const blocks = $getRoot().getChildren() as any[];
			blocks[2].getFirstChild().setTextContent('Another edited paragraph.');
		});
		const range = await diffVersions(later, 0, 2);

		expect(range.view).toBe('combined');
		expect(range.isAttributed).toBe(true);
		expect(range.changes).toHaveLength(3);
	}
);

test(
	'a comparison with many changed blocks is loaded a page at a time',
	{ timeout: 120_000 },
	async () => {
		let huge = [
			row(
				seedState(article(), () => $bigArticle(BLOCKS * 10)),
				'alice',
				1000
			),
		];

		huge = await edit(huge, 'bob', () => {
			for (const text of $getRoot().getAllTextNodes()) {
				text.setTextContent(`${text.getTextContent()} reworded`);
			}
		});

		const first = await timed(() => diffVersions(huge, 0, 1));
		const again = await timed(() => diffVersions(huge, 0, 1));
		const next = await timed(() => diffPage(huge, 0, 1, 1));

		const after = await restarted(huge[0], huge[1]);
		const fromStored = await timed(() => after.diffVersions(huge, 0, 1));

		report('10,000 blocks, every text changed, first page loaded the first time', first.ms);
		report('10,000 blocks, every text changed, first page loaded again', again.ms, CACHED_BUDGET);
		report('10,000 blocks, every text changed, second page', next.ms, CACHED_BUDGET);
		// Not within the cached budget.
		report(
			'10,000 blocks, every text changed, first page with nothing in memory',
			fromStored.ms,
			DIFF_BUDGET
		);

		for (const { result } of [first, again, fromStored]) {
			expect(result.total).toBe(BLOCKS * 10);
			expect(result.pages).toBe((BLOCKS * 10) / PAGE_ROWS);
			expect(result.changes).toHaveLength(PAGE_ROWS);
			expect(result.changes[0].start).toEqual({ older: 1, newer: 1 });
		}

		expect(again.result.changes).toEqual(first.result.changes);
		expect(fromStored.result.changes).toEqual(first.result.changes);
		expect(next.result.changes).toHaveLength(PAGE_ROWS);
		expect(next.result.changes[0]).not.toEqual(first.result.changes[0]);
	}
);
