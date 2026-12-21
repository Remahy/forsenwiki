import { COMMAND_PRIORITY_CRITICAL, FORMAT_ELEMENT_COMMAND } from 'lexical';
import { defineExtension } from '@lexical/extension';

import { getSelectedElements } from '../utils/getSelection';

// Rich text only aligns element nodes, and would align the root for a selected
// video embed; this aligns block decorators themselves.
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
