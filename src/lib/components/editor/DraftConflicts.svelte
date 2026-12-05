<script>
	import './Diff.css';

	import { $getBlockById as getBlockById } from '@lexical/extension';
	import { onMount } from 'svelte';

	import { diffCombined } from '$lib/lexical/diff/combined';
	import { renderDiffBlocks } from '$lib/lexical/diff/render';
	import {
		$readBlock as readBlock,
		$useChunk as useChunk,
		$useVersion as useVersion,
		openParts,
		getResolutions,
		resolveConflict,
	} from '$lib/y/conflicts';
	import { applyColor, removeColor } from './config/diff';
	import Box from '../Box.svelte';
	import Button from '../Button.svelte';
	import DiffLegend from './DiffLegend.svelte';

	/**
	 * @typedef {import('$lib/y/conflicts').Conflict} Conflict
	 * @typedef {import('$lib/y/conflicts').Conflicts} Conflicts
	 * @typedef {import('$lib/y/conflicts').SerializedNode} SerializedNode
	 * @typedef {import('$lib/y/pieces').Chunk} Chunk
	 * @typedef {import('$lib/y/pieces').Piece} Piece
	 * @typedef {{ key: string, conflict: Conflict, chunk: Chunk | null, html?: Record<'yours' | 'theirs' | 'merged', string> }} Row
	 */

	/** @type {{ editor: import('lexical').LexicalEditor, found: Conflicts, behind?: boolean }} */
	let { editor, found, behind = false } = $props();

	/** @type {HTMLElement | undefined} */
	let heading = $state();

	$effect(() => {
		if (behind && heading) {
			heading.scrollIntoView({ behavior: 'smooth', block: 'start' });
		}
	});

	// svelte-ignore state_referenced_locally
	let pending = $state.raw(found.conflicts);

	/** @type {Row[]} */
	let rows = $state.raw([]);

	/** @type {Array<{ title: string, html: 'yours' | 'theirs' | 'merged', side: import('$lib/y/conflicts').Side | null, action: string }>} */
	const VERSIONS = [
		{ title: 'Yours', html: 'yours', side: 'yours', action: 'Use mine' },
		{ title: 'Saved by others since', html: 'theirs', side: 'theirs', action: 'Use theirs' },
		{ title: 'In the editor now', html: 'merged', side: null, action: 'Keep this' },
	];

	/**
	 * @param {SerializedNode | null} node
	 */
	const createState = (node) => ({ root: { children: node ? [node] : [] } });

	/**
	 * @param {SerializedNode | null} block
	 * @param {Piece[] | undefined} pieces
	 */
	const shown = (block, pieces) =>
		block && pieces ? { ...block, children: pieces.flat() } : block;

	/**
	 * @param {Array<[base: SerializedNode | null, version: SerializedNode | null]>} pairs
	 */
	const renderCards = async (pairs) => {
		const marked = pairs.map(([base, version]) => {
			const diff = diffCombined(createState(base), createState(version)).rows;

			return diff.length ? diff.flatMap((row) => row.columns[0]) : version ? [version] : [];
		});
		const rendered = await renderDiffBlocks(marked.flat());
		let next = 0;

		return marked.map((blocks) => rendered.slice(next, (next += blocks.length)).join(''));
	};

	/** @type {WeakMap<HTMLElement, true>} */
	const marked = new WeakMap();

	const markBlocks = () => {
		const ids = new Set(pending.map((conflict) => conflict.id));

		editor.read(() => {
			for (const conflict of found.conflicts) {
				const node = getBlockById(conflict.id);
				const element = node && editor.getElementByKey(node.getKey());

				if (!element) {
					continue;
				}

				if (ids.has(conflict.id)) {
					applyColor(element, 'change');
					marked.set(element, true);
				} else if (marked.has(element)) {
					removeColor(element, 'change');
					marked.delete(element);
				}
			}
		});
	};

	let renders = 0;

	const refresh = async () => {
		const resolved = getResolutions(found);
		const previous = new Map(rows.map((row) => [row.key, row.html]));
		/** @type {Row[]} */
		const next = [];
		/** @type {Array<[SerializedNode | null, SerializedNode | null]>} */
		const pairs = [];

		for (const conflict of pending) {
			const merged = editor.read(() => readBlock(conflict.id));

			for (const chunk of openParts(resolved, conflict, merged)) {
				const base = shown(conflict.base, chunk?.base);

				next.push({
					key: `${conflict.id}@${chunk?.key ?? ''}`,
					conflict,
					chunk,
					html: previous.get(`${conflict.id}@${chunk?.key ?? ''}`),
				});
				pairs.push(
					[base, shown(conflict.yours, chunk?.yours)],
					[base, shown(conflict.theirs, chunk?.theirs)],
					[base, shown(merged, chunk?.merged)]
				);
			}
		}

		const left = new Set(next.map((row) => row.conflict));

		pending = pending.filter((conflict) => left.has(conflict));
		rows = next;
		markBlocks();

		const render = ++renders;
		const html = await renderCards(pairs);

		if (render === renders) {
			rows = next.map((row, index) => ({
				...row,
				html: { yours: html[index * 3], theirs: html[index * 3 + 1], merged: html[index * 3 + 2] },
			}));
		}
	};

	onMount(() => {
		refresh().catch(console.error);

		/** @type {ReturnType<typeof setTimeout> | undefined} */
		let timer;

		const unregister = editor.registerUpdateListener(({ dirtyElements, dirtyLeaves }) => {
			markBlocks();

			if (dirtyElements.size || dirtyLeaves.size) {
				clearTimeout(timer);
				timer = setTimeout(() => refresh().catch(console.error), 300);
			}
		});

		return () => {
			clearTimeout(timer);
			unregister();
		};
	});

	/**
	 * @param {Row} row
	 * @param {import('$lib/y/conflicts').Side | null} side
	 */
	const pick = (row, side) => {
		const { conflict, chunk } = row;

		if (side) {
			editor.update(
				() => (chunk ? useChunk(conflict, chunk.key, side) : useVersion(found, conflict, side)),
				{ discrete: true }
			);
		}

		resolveConflict(found, conflict, chunk);
		refresh().catch(console.error);
	};
</script>

{#if rows.length}
	<Box class="flex flex-col gap-2 p-4" role="region" aria-labelledby="draft-conflicts-heading">
		<div
			id="draft-conflicts-heading"
			class="mb-5 border-b border-black/25 dark:border-white/25"
			bind:this={heading}
		>
			<strong>Conflicts from the published article since your last modification to the draft</strong
			>
		</div>
		{#if behind}
			<p role="alert">
				Others saved this article while you were editing, so it wasn't submitted. Choose what to
				keep, then submit again.
			</p>
		{/if}
		<DiffLegend />

		{#each rows as row, index (row.key)}
			<div
				class="grid grid-cols-1 gap-2 rounded-sm p-2 md:grid-cols-3 {index % 2
					? 'bg-black/10 dark:bg-white/5'
					: ''}"
				data-row={row.key}
			>
				{#each VERSIONS as version (version.title)}
					<div class="flex min-w-0 flex-col gap-2 rounded-sm p-2" data-version={version.html}>
						<span class="text-xs font-bold text-slate-600 dark:text-slate-400">{version.title}</span
						>
						<div class="article-root prose dark:prose-invert max-w-[unset] grow overflow-x-auto">
							<!-- eslint-disable-next-line svelte/no-at-html-tags -->
							{@html row.html?.[version.html] ?? ''}
						</div>
						<Button class="self-start" onclick={() => pick(row, version.side)}>
							{version.action}
						</Button>
					</div>
				{/each}
			</div>
		{/each}
	</Box>
{/if}
