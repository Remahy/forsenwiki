import { expect, test } from 'vitest';
import { getExtensionDependencyFromEditor } from '@lexical/extension';
import { YCollabExtension } from '@lexical/y';
import {
	$createParagraphNode as createParagraphNode,
	$createTextNode as createTextNode,
	$getEditor,
	$getRoot,
	type LexicalEditor,
} from 'lexical';
import { base64ToUint8Array } from 'uint8array-extras';

import { articleExtension } from '#lib/components/editor/config/article.js';
import { EDITOR_IS_READONLY } from '#lib/constants/constants.js';
import { getYAndEditor, readState, seedState } from './headless';
import { migrateLayout, withCurrentLayoutV2 } from './layout';
import { getLayout, pending, stored, storedJSON } from './layout.fixtures';
import { convertUpdateFormatV1ToV2, convertUpdateFormatV2ToV1, mergePostUpdatesV2 } from './utils';

// Seeded by @lexical/y 0.53.1-nightly.20261109.0, which wrote layout 3: a heading and "Hello **world**".
const LAYOUT_3 = base64ToUint8Array(
	'AAMAAwEJ6au3j4HOlQ8HCBICDAIKAloAABEoBAQAhwCEAIYAhACGAIcAKK0BmAFsZXhpY2FsLXlsZXhpY2FsLXk6MWxleGljYWwteWxleGljYWwteTozbGV4aWNhbC15bGV4aWNhbC15LXNjaGVtYToxbGV4aWNhbC15azpoZWFkaW5nbGV4aWNhbC15azpwYXJhZ3JhcGhsZXhpY2FsLXlUaXRsZcK2SGVsbG8gZjpib2xkd29ybGRmOmJvbGTCtnRwOnRhZwkLCQsJEkkBCwkFAUYABQZBAAUDAQUAAkMAAkEFAQ4AeHh4dwRsaW5ldwRsaW5leHUBfQZ3B2hlYWRpbmd3AmgyAA=='
);

const config = () => articleExtension(null, EDITOR_IS_READONLY, null);

const $json = () => $getRoot().exportJSON();

const getStatus = (editor: LexicalEditor) =>
	getExtensionDependencyFromEditor(editor, YCollabExtension).output.yStatus.value;

test('a document of an older layout opens read only', () => {
	const article = getYAndEditor(config(), LAYOUT_3);

	try {
		expect(getStatus(article.editor)).toEqual({
			kind: 'readonly',
			cause: { code: 'layout-older', layout: 3 },
		});
	} finally {
		article.dispose();
	}
});

test('a migrated document reads the same and can be edited', async () => {
	const migrated = withCurrentLayoutV2(LAYOUT_3);
	const article = getYAndEditor(config(), migrated);

	try {
		expect(getStatus(article.editor)).toEqual({ kind: 'active' });
		expect(readState(config(), migrated, $json)).toEqual(readState(config(), LAYOUT_3, $json));

		article.editor.update(
			() => {
				$getRoot().append(createParagraphNode().append(createTextNode('more')));
			},
			{ discrete: true }
		);

		expect(readState(config(), await article.encodeV2(), () => $getRoot().getTextContent())).toBe(
			'Title\n\nHello world\n\nmore'
		);
	} finally {
		article.dispose();
	}
});

test('a version stored before the migration is read as it was', () => {
	expect(readState(config(), LAYOUT_3, () => $getRoot().getTextContent())).toBe(
		'Title\n\nHello world'
	);
});

test('a migrated or new document needs no migration', () => {
	const migrated = withCurrentLayoutV2(LAYOUT_3);
	const seeded = seedState(config(), () => {});

	expect(migrateLayout(convertUpdateFormatV2ToV1(migrated))).toBeNull();
	expect(migrateLayout(convertUpdateFormatV2ToV1(seeded))).toBeNull();
	expect(withCurrentLayoutV2(seeded)).toBe(seeded);
});

const $state = () => $getEditor().getEditorState().toJSON();

const merge = (...updates: Uint8Array[]) => mergePostUpdatesV2(updates as never);

test('every node of an older layout reads the same after the migration', () => {
	const migrated = withCurrentLayoutV2(stored);
	const article = getYAndEditor(config(), migrated);

	try {
		expect(getStatus(article.editor)).toEqual({ kind: 'active' });
		expect(article.editor.getEditorState().toJSON()).toEqual(storedJSON);
		expect(readState(config(), migrated, $state)).toEqual(storedJSON);
	} finally {
		article.dispose();
	}
});

test('a version of every node stored before the migration is read as it was', () => {
	expect(getLayout(stored)).toBe(3);
	expect(readState(config(), stored, $state)).toEqual(storedJSON);
});

test('an edit waiting for an earlier one is left out of the migration and applies when that one arrives', () => {
	const rows = merge(stored, pending.c2);
	const migration = convertUpdateFormatV1ToV2(migrateLayout(convertUpdateFormatV2ToV1(rows))!);

	expect(getLayout(rows, migration)).toBeNull();
	expect(readState(config(), merge(rows, migration), $state)).toEqual(storedJSON);
	expect(
		readState(config(), merge(stored, migration, pending.c1), () => $getRoot().getTextContent())
	).not.toContain('c2');
	expect(readState(config(), merge(rows, migration, pending.c1), $state)).toEqual(pending.json);
});

test('a version holding an edit that waits for an earlier one is read without it', () => {
	expect(readState(config(), merge(stored, pending.c2), $state)).toEqual(storedJSON);
});
