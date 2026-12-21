import { CAN_REDO_COMMAND, CAN_UNDO_COMMAND, COMMAND_PRIORITY_LOW, mergeRegister } from 'lexical';
import { defineExtension, signal } from '@lexical/extension';

export const UndoStateExtension = defineExtension({
	name: 'article/undo-state',
	build: () => ({ canUndo: signal(false), canRedo: signal(false) }),
	register: (editor, _config, state) => {
		const { canUndo, canRedo } = state.getOutput();

		return mergeRegister(
			editor.registerCommand(
				CAN_UNDO_COMMAND,
				(payload) => {
					canUndo.value = payload;
					return false;
				},
				COMMAND_PRIORITY_LOW
			),
			editor.registerCommand(
				CAN_REDO_COMMAND,
				(payload) => {
					canRedo.value = payload;
					return false;
				},
				COMMAND_PRIORITY_LOW
			)
		);
	},
});
