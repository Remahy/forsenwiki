// Realistically only used by backend.
import { buildEditorFromExtensions, getExtensionDependencyFromEditor } from '@lexical/extension';
import { HeadlessExtension } from '@lexical/headless';
import {
	createYCollabConfig,
	createYDoc,
	isYWarning,
	UNSUPPORTED_LAYOUT_WARNING,
	YCollabExtension,
} from '@lexical/y';
import { readYState, seedYState, YHeadlessError } from '@lexical/y/headless';
import { $getRoot, $parseSerializedNode } from 'lexical';

import { logYWarning, yCollabInput, yHeadlessConfig } from './config';
import { readableState } from './layout';
import {
	convertUpdateFormatV1ToV2,
	convertUpdateFormatV2ToV1,
	encodeYDocToUpdateV2,
	hasLegacyData,
} from './utils';

const settle = () => new Promise((resolve) => setTimeout(resolve));

/**
 * @param {Uint8Array} updateV2
 */
export function isLegacyUpdate(updateV2) {
	const doc = createYDoc(convertUpdateFormatV2ToV1(updateV2));

	try {
		return hasLegacyData(doc);
	} finally {
		doc.destroy();
	}
}

/**
 * @param {import('lexical').AnyLexicalExtensionArgument} extension
 * @param {Uint8Array | null} [updateV2]
 */
export function getYAndEditor(extension, updateV2 = null) {
	const doc = createYDoc(updateV2 ? convertUpdateFormatV2ToV1(updateV2) : null);
	const editor = buildEditorFromExtensions(
		HeadlessExtension,
		extension,
		createYCollabConfig(yCollabInput(doc, { synced: true, captureTimeout: null }))
	);
	const { binding } = getExtensionDependencyFromEditor(editor, YCollabExtension).output;

	const flush = () => editor.update(() => {}, { discrete: true });

	flush();

	return {
		editor,
		doc,
		binding,
		/** Waits for the follow-ups of the last update. */
		encodeV2: async () => {
			flush();
			await settle();
			flush();

			return encodeYDocToUpdateV2(doc);
		},
		dispose: () => {
			editor.dispose();
			doc.destroy();
		},
	};
}

/**
 * @template T
 * @param {import('lexical').AnyLexicalExtensionArgument} extension
 * @param {Uint8Array} updateV2
 * @param {() => T} $read
 */
export function readState(extension, updateV2, $read) {
	const state = convertUpdateFormatV2ToV1(updateV2);
	const config = yHeadlessConfig(extension);

	/** @param {Error} warning */
	const onWarn = (warning) => {
		if (!(isYWarning(warning) && warning.code === UNSUPPORTED_LAYOUT_WARNING)) {
			logYWarning(warning);
		}
	};

	try {
		return readYState(state, { ...config, onWarn }, $read);
	} catch (err) {
		const readable =
			err instanceof YHeadlessError && err.code === 'read-only' && readableState(state);

		if (!readable) {
			throw err;
		}

		return readYState(readable, config, $read);
	}
}

/**
 * @param {import('lexical').AnyLexicalExtensionArgument} extension
 * @param {() => void} $build
 */
export function seedState(extension, $build) {
	return convertUpdateFormatV1ToV2(seedYState(yHeadlessConfig(extension), $build));
}

/**
 * @param {import('lexical').AnyLexicalExtensionArgument} extension
 * @param {import('lexical').SerializedEditorState} json
 */
export function seedFromJSON(extension, json) {
	return seedState(extension, () => {
		const root = $getRoot();

		root.clear();

		for (const child of json.root.children) {
			root.append($parseSerializedNode(child));
		}
	});
}
