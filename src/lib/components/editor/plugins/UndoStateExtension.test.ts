import { afterEach, expect, test } from 'vitest';
import { CAN_REDO_COMMAND, CAN_UNDO_COMMAND } from 'lexical';
import {
	buildEditorFromExtensions,
	getExtensionDependencyFromEditor,
	type LexicalEditorWithDispose,
} from '@lexical/extension';

import { UndoStateExtension } from './UndoStateExtension';

const editors: LexicalEditorWithDispose[] = [];

afterEach(() => {
	editors.splice(0).forEach((editor) => editor.dispose());
});

test('keeps the last undo and redo state for toolbars that mount later', () => {
	const editor = buildEditorFromExtensions(UndoStateExtension);
	editors.push(editor);
	const { canUndo, canRedo } = getExtensionDependencyFromEditor(editor, UndoStateExtension).output;

	expect([canUndo.value, canRedo.value]).toEqual([false, false]);

	editor.dispatchCommand(CAN_UNDO_COMMAND, true);
	editor.dispatchCommand(CAN_REDO_COMMAND, true);
	expect([canUndo.value, canRedo.value]).toEqual([true, true]);

	editor.dispatchCommand(CAN_UNDO_COMMAND, false);
	expect([canUndo.value, canRedo.value]).toEqual([false, true]);
});
