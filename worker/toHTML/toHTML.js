import '../registerDOM.js';

import { $getEditor, $getRoot, $nodesOfType } from 'lexical';
import { $generateHtmlFromNodes } from '@lexical/html';
import { buildEditorFromExtensions } from '@lexical/extension';
import { HeadlessExtension } from '@lexical/headless';
import { createHash } from 'node:crypto';
import { base64ToUint8Array } from 'uint8array-extras';

import { readState } from '#lib/y/headless.js';
import { YJS13 } from '#lib/y/rows.js';
import { legacyUpdateToJSON } from '#lib/yjs/legacyUpdateToJSON.js';
import { articleExtension } from '#lib/components/editor/config/article.js';
import { EDITOR_IS_READONLY } from '#lib/constants/constants.js';
import { ImageNode } from '#lib/lexical/custom.js';
import { migrations } from '#lib/components/editor/migrations/index.js';
import { diffCombined } from '#lib/lexical/diff/combined.js';
import { getSerializedBlockId } from '#lib/lexical/diff/helpers.js';
import { diffSplit } from '#lib/lexical/diff/split.js';
import { renderDiffBlocks } from '#lib/lexical/diff/render.js';
import { relinkInternal } from '#lib/lexical/relinkInternal.js';
import { $migrateTableWidths } from '#lib/y/tableWidths.js';
import { twitchThumbnailURL } from './twitchThumbnailURL';

const $$getTextInEditor = () => {
	return $getRoot().getTextContent().trim().replace(/\n+/gm, '\n');
};

const $$getFirstImage = () => {
	const images = $nodesOfType(ImageNode);
	const firstImage = /** @type {ImageNode | null} */ (images?.[0]);

	return firstImage?.getSrc() || '';
};

/**
 * @param {string} html
 */
const addTwitchThumbnails = async (html) => {
	if (!html.includes('data-replace-me')) {
		return html;
	}

	const replacedHTML = new DOMParser().parseFromString(
		`<html><body>${html}</body></html>`,
		'text/html'
	);
	/** @type {NodeListOf<HTMLImageElement>} */
	const twitchImages = replacedHTML.querySelectorAll('img[data-lexical-twitch][data-replace-me]');

	for (let index = 0; index < twitchImages.length; index++) {
		const image = twitchImages[index];
		const thumbnailURL = await twitchThumbnailURL({ url: image.src });

		image.src = /** @type {string} */ (thumbnailURL);
	}

	return replacedHTML.body.innerHTML;
};

const $$render = () => {
	const editor = $getEditor();
	const text = $$getTextInEditor().replace(/\n/g, ' ');
	const image = $$getFirstImage();
	const html = $generateHtmlFromNodes(editor, null);

	return { html, text, image };
};

/**
 * @typedef {import('#lib/lexical/signature.js').SerializedNode} SerializedNode
 * @typedef {import('#lib/lexical/signature.js').SerializedState} SerializedState
 * @typedef {import('#lib/lexical/diff/helpers.js').Author} Author
 */

/**
 * @template T
 * @param {import('lexical').SerializedEditorState} json
 * @param {() => T} $read
 */
const readWithPxWidths = (json, $read) => {
	const editor = buildEditorFromExtensions(
		HeadlessExtension,
		articleExtension(null, EDITOR_IS_READONLY, null)
	);

	try {
		editor.setEditorState(editor.parseEditorState(json));
		editor.update($migrateTableWidths, { discrete: true });

		return editor.read($read);
	} finally {
		editor.dispose();
	}
};

/**
 * @param {{ update: string, html?: boolean, hasPercentWidths?: boolean }} data
 */
export const readVersion = async ({ update, html = false, hasPercentWidths = false }) => {
	const $read = () => ({
		state: /** @type {SerializedState} */ (
			/** @type {unknown} */ ($getEditor().getEditorState().toJSON())
		),
		rendered: html ? $$render() : null,
	});
	const state = base64ToUint8Array(update);
	const read = hasPercentWidths
		? readWithPxWidths(
				readState(articleExtension(null, EDITOR_IS_READONLY, null), state, () =>
					$getEditor().getEditorState().toJSON()
				),
				$read
			)
		: readState(articleExtension(null, EDITOR_IS_READONLY, null), state, $read);

	return {
		json: JSON.stringify(read.state),
		/** @type {Array<[id: string | null, hash: string]>} */
		blocks: read.state.root.children.map((block) => [
			getSerializedBlockId(block) ?? null,
			createHash('sha1').update(JSON.stringify(block)).digest('base64'),
		]),
		article: read.rendered && {
			...read.rendered,
			html: await addTwitchThumbnails(read.rendered.html),
		},
	};
};

/**
 * @param {import('#lib/lexical/diff/helpers.js').DiffRow[]} rows
 * @param {number} column
 * @returns {Promise<string[]>} The HTML of that column of each row.
 */
const renderDiffColumn = async (rows, column) => {
	const rendered = await renderDiffBlocks(
		rows.flatMap((row) => row.columns[column]),
		addTwitchThumbnails
	);
	let next = 0;

	return rows.map((row) => rendered.slice(next, (next += row.columns[column].length)).join(''));
};

const DIFF_VIEWS = { split: diffSplit, combined: diffCombined };

/**
 * @param {{ older: string, newer: string, view: keyof typeof DIFF_VIEWS, timeout?: number, author?: Author, blocks?: Record<string, Author>, removed?: Record<string, Author> }} data
 */
export const compareVersions = async ({
	older,
	newer,
	view,
	timeout,
	author,
	blocks = {},
	removed = {},
}) =>
	DIFF_VIEWS[view](JSON.parse(older), JSON.parse(newer), {
		timeout,
		attribute: (ids) =>
			author ??
			(ids.newer !== undefined ? blocks[ids.newer] : undefined) ??
			(ids.older !== undefined ? (removed[ids.older] ?? blocks[ids.older]) : undefined),
	});

/**
 * @param {{ rows: import('#lib/lexical/diff/helpers.js').DiffRow[] }} data
 * @returns {Promise<Array<{ columns: string[], start?: { older: number, newer: number } }>>}
 */
export const renderRows = async ({ rows }) => {
	if (!rows.length) {
		return [];
	}

	const columns = await Promise.all(
		rows[0].columns.map((_column, index) => renderDiffColumn(rows, index))
	);

	return rows.map((row, index) => ({
		columns: columns.map((column) => column[index]),
		start: row.start,
	}));
};

/**
 * @param {({ job: 'version' } & Parameters<typeof readVersion>[0]) | ({ job: 'compare' } & Parameters<typeof compareVersions>[0]) | ({ job: 'render' } & Parameters<typeof renderRows>[0]) | { job?: undefined, config: string, update?: string, content?: string, format?: import('#lib/y/rows.js').YPostUpdateFormat, titles?: Record<string, string>, hasPercentWidths?: boolean }} data
 * @returns {Promise<any>}
 */
export const toHTMLWorker = async (data) => {
	if (data.job === 'version') {
		return readVersion(data);
	}

	if (data.job === 'compare') {
		return compareVersions(data);
	}

	if (data.job === 'render') {
		return renderRows(data);
	}

	const { config, content, update, format, titles, hasPercentWidths } = data;

	if (!config) {
		throw new Error('No config string provided.');
	}

	if (!content && !update) {
		throw new Error('No content and/or update provided.');
	}

	const cfg = articleExtension;

	const $render = $$render;

	/** @type {ReturnType<typeof $render>} */
	let rendered;
	if (update && format !== YJS13 && !titles && !hasPercentWidths) {
		rendered = readState(cfg(null, EDITOR_IS_READONLY, null), base64ToUint8Array(update), $render);
	} else {
		const editor = buildEditorFromExtensions(
			HeadlessExtension,
			cfg(null, EDITOR_IS_READONLY, null)
		);

		/** @type {import('lexical').SerializedEditorState} */
		let json;
		if (!update) {
			json = JSON.parse(/** @type {string} */ (content));
		} else if (format === YJS13) {
			json = legacyUpdateToJSON(base64ToUint8Array(update));
		} else {
			json = readState(cfg(null, EDITOR_IS_READONLY, null), base64ToUint8Array(update), () =>
				$getEditor().getEditorState().toJSON()
			);
		}

		if (titles) {
			relinkInternal(json, titles);
		}

		editor.setEditorState(editor.parseEditorState(json));

		migrations(editor);

		if (hasPercentWidths) {
			editor.update($migrateTableWidths, { discrete: true });
		}

		rendered = editor.read($render);
		editor.dispose();
	}

	const { html, text, image } = rendered;

	let replacedHTMLString = await addTwitchThumbnails(html);

	return { html: replacedHTMLString, text, image };
};
