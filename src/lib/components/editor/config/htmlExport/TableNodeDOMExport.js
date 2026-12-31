import { ATableNode } from '#lib/lexical/custom.js';
import {
	$hasScrollWrapper as hasScrollWrapper,
	TABLE_SCROLL_CLASSES,
} from '#lib/components/editor/plugins/Overrides/Table/ATableNode.js';

/**
 * @type {[import("lexical").Klass<LexicalNode>, (editor: LexicalEditor, target: LexicalNode) => import("lexical").DOMExportOutput]}
 */
export default [
	ATableNode,
	(editor, node) => {
		const output = node.exportDOM(editor);

		return {
			...output,
			after: (generatedElement) => {
				// Called during the HTML export, which already reads the editor state.
				const isWrapped = hasScrollWrapper(/** @type {ATableNode} */ (node));

				const table = output.after ? output.after(generatedElement) : generatedElement;

				const clonedTable = /** @type {HTMLElement} */ (table?.cloneNode(true));

				const tcs = [...clonedTable.querySelectorAll('td'), ...clonedTable.querySelectorAll('th')];

				tcs.forEach((td) => {
					td.style.removeProperty('width');
					td.style.removeProperty('min-width');
				});

				if (!isWrapped) {
					return clonedTable;
				}

				/**
				 * <div class="overflow-x-auto">
				 * 	<div class="inline-block min-w-full align-middle">
				 * 		<div class="overflow-clip">
				 * 			<table></table>
				 * 		</div>
				 * 	</div>
				 * </div>
				 */

				const wrapper = document.createElement('div');
				wrapper.classList.add(...TABLE_SCROLL_CLASSES);
				const wrapper2 = document.createElement('div');
				wrapper2.classList.add('inline-block', 'min-w-full', 'align-middle');
				const wrapper3 = document.createElement('div');
				wrapper3.classList.add('overflow-clip');

				wrapper3.append(clonedTable);

				wrapper2.append(wrapper3);
				wrapper.append(wrapper2);

				return wrapper;
			},
		};
	},
];
