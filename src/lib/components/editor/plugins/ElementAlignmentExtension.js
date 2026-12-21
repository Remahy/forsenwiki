import { COMMAND_PRIORITY_CRITICAL, FORMAT_ELEMENT_COMMAND } from 'lexical';
import { defineExtension } from '@lexical/extension';

import { getSelectedElements } from '../utils/getSelection';

/**
 * Lexical's own handler aligns the root when a video embed is selected, so we handle it ourselves.
 */
export const ElementAlignmentExtension = defineExtension({
	name: 'article/element-alignment',
	register: (editor) =>
		editor.registerCommand(
			FORMAT_ELEMENT_COMMAND,
			(format) => {
				for (const node of getSelectedElements()) {
					node.setFormat(format);
				}
				return true;
			},
			COMMAND_PRIORITY_CRITICAL
		),
});
