import { expect, test } from 'vitest';
import { getExtensionDependencyFromEditor } from '@lexical/extension';
import { YCollabExtension } from '@lexical/y';
import {
	$createParagraphNode as createParagraphNode,
	$createTextNode as createTextNode,
	$getRoot,
	type LexicalEditor,
} from 'lexical';
import { base64ToUint8Array } from 'uint8array-extras';

import { articleExtension } from '$lib/components/editor/config/article';
import { EDITOR_IS_READONLY } from '$lib/constants/constants';
import { getYAndEditor, readState, seedState } from './headless';
import { migrateLayout, withCurrentLayoutV2 } from './layout';
import { convertUpdateFormatV2ToV1 } from './utils';

// Seeded by @lexical/y 0.53.1-nightly.20261109.0, which wrote layout 3: a heading and "Hello **world**".
const LAYOUT_3 = base64ToUint8Array(
	'AAMAAwEJ6au3j4HOlQ8HCBICDAIKAloAABEoBAQAhwCEAIYAhACGAIcAKK0BmAFsZXhpY2FsLXlsZXhpY2FsLXk6MWxleGljYWwteWxleGljYWwteTozbGV4aWNhbC15bGV4aWNhbC15LXNjaGVtYToxbGV4aWNhbC15azpoZWFkaW5nbGV4aWNhbC15azpwYXJhZ3JhcGhsZXhpY2FsLXlUaXRsZcK2SGVsbG8gZjpib2xkd29ybGRmOmJvbGTCtnRwOnRhZwkLCQsJEkkBCwkFAUYABQZBAAUDAQUAAkMAAkEFAQ4AeHh4dwRsaW5ldwRsaW5leHUBfQZ3B2hlYWRpbmd3AmgyAA=='
);

const config = () => articleExtension(null, EDITOR_IS_READONLY, null);

const $json = () => $getRoot().exportJSON();

const statusOf = (editor: LexicalEditor) =>
	getExtensionDependencyFromEditor(editor, YCollabExtension).output.yStatus.value;

test('a document of an older layout opens read only', () => {
	const article = getYAndEditor(config(), LAYOUT_3);

	try {
		expect(statusOf(article.editor)).toEqual({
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
		expect(statusOf(article.editor)).toEqual({ kind: 'active' });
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
