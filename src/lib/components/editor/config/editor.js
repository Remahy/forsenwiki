import { defineExtension } from '@lexical/extension';

import { ATableExtension } from '../plugins/Overrides/Table/ATableExtension';
import { SelectionOverridesExtension } from '../plugins/SelectionOverridesExtension';
import { FloatBlockExtension } from '../plugins/FloatBlock/FloatBlockExtension';
import { EditorShortcutsExtension } from '../plugins/EditorShortcutsExtension';
import { ElementAlignmentExtension } from '../plugins/ElementAlignmentExtension';
import { UndoStateExtension } from '../plugins/UndoStateExtension';
import { GalleryEmblaExtension } from '../plugins/Gallery/GalleryEmblaExtension';
import { ImageExtension } from '../plugins/Image/ImageExtension';
import { VideoEmbedExtension } from '../plugins/VideoEmbed/VideoEmbedExtension';
import { TreeviewExtension } from '../Treeview/TreeviewExtension';

export const editorExtension = defineExtension({
	name: 'article/editor',
	dependencies: [
		ATableExtension,
		SelectionOverridesExtension,
		FloatBlockExtension,
		EditorShortcutsExtension,
		ElementAlignmentExtension,
		UndoStateExtension,
		GalleryEmblaExtension,
		ImageExtension,
		VideoEmbedExtension,
		TreeviewExtension,
	],
});
