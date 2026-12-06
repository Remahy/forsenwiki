import { createYDoc } from '@lexical/y';
import { gunzipSync } from 'fflate';
import type { SerializedEditorState } from 'lexical';
import { base64ToUint8Array } from 'uint8array-extras';

import { getOlderLayout } from './layout';
import { convertUpdateFormatV2ToV1, mergePostUpdatesV2 } from './utils';
import fixture from './layout3.fixture.json';

// Written by @lexical/y 0.53.1-nightly.20261109.0 (layout 3) with the article editor of 81ab9bf9. All V2.
const bytes = (base64: string) => base64ToUint8Array(base64);

/** Every node type the article editor has, then an edit by someone else that removes the quote. */
export const rows = fixture.rows.map(bytes);
export const stored = mergePostUpdatesV2(rows as never);
/** `stored` as the old release read it. */
export const storedJSON = fixture.json as unknown as SerializedEditorState;

/** Two edits by one client on top of `stored`: `c2` types " c2" into the paragraph `c1` adds. */
export const pending = {
	c1: bytes(fixture.pending.c1),
	c2: bytes(fixture.pending.c2),
	json: fixture.pending.json as unknown as SerializedEditorState,
};

/** `stored` with "typed in an old tab" inserted first, by a tab that still runs the old release. */
export const oldTab = bytes(fixture.oldTab);

/** A Yjs 13 article and the old release's conversion of it. */
export const legacy = {
	firstRow: bytes(fixture.legacy.firstRow),
	legacy: bytes(fixture.legacy.legacy),
	seed: bytes(fixture.legacy.seed),
};

/** 400 paragraphs of 205 characters. */
export const large = () => gunzipSync(bytes(fixture.large));

/** The older layout `updates` are on, null when current. */
export const getLayout = (...updates: Uint8Array[]) => {
	const doc = createYDoc(convertUpdateFormatV2ToV1(mergePostUpdatesV2(updates as never)));

	try {
		return getOlderLayout(doc);
	} finally {
		doc.destroy();
	}
};
