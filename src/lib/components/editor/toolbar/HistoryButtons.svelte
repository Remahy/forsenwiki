<script>
	import { Redo2Icon, Undo2Icon } from '@lucide/svelte';
	import { UNDO_COMMAND, REDO_COMMAND } from 'lexical';
	import { getExtensionDependencyFromEditor } from '@lexical/extension';
	import { getEditor } from '#lib/components/editor/context.js';

	import { ctrlKey, shiftKey } from '#lib/environment/environment.js';
	import { IS_APPLE } from '#lib/environment/utils.js';
	import { keepEditorFocus } from '#lib/components/editor/utils/keepEditorFocus.js';
	import { fromSignal } from '#lib/utils/fromSignal.svelte.js';
	import { UndoStateExtension } from '../plugins/UndoStateExtension';
	import EditorButton from './EditorButton.svelte';

	let editor = $derived(getEditor?.());

	const undoState = getExtensionDependencyFromEditor(getEditor(), UndoStateExtension).output;
	const canUndo = fromSignal(undoState.canUndo);
	const canRedo = fromSignal(undoState.canRedo);

	const undo = () => {
		editor.dispatchCommand(UNDO_COMMAND, undefined);
	};

	const redo = () => {
		editor.dispatchCommand(REDO_COMMAND, undefined);
	};
</script>

<EditorButton
	title="Undo ({ctrlKey}Z)"
	on:click={undo}
	onmousedown={keepEditorFocus}
	disabled={!canUndo.current}
>
	<Undo2Icon size="16" />
</EditorButton>

<!-- Lexical only binds Ctrl+Y outside Apple devices, Shift+Z works everywhere. -->
<EditorButton
	title="Redo ({ctrlKey}{IS_APPLE ? `${shiftKey}Z` : 'Y'})"
	on:click={redo}
	onmousedown={keepEditorFocus}
	disabled={!canRedo.current}
>
	<Redo2Icon size="16" />
</EditorButton>
