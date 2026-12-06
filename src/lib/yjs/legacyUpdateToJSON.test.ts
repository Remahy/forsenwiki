import { expect, test } from 'vitest';
import { $createParagraphNode, $createTextNode, $getRoot } from 'lexical';
import { $createLinkNode } from '@lexical/link';
import { $createTableNodeWithDimensions } from '@lexical/table';

import { legacyUpdateToJSON } from './legacyUpdateToJSON';
import { legacyEdit } from './legacy.fixtures';

test('a Yjs 13 version of an article reads as Lexical JSON', () => {
	const json = legacyUpdateToJSON(
		legacyEdit(() => {
			$getRoot().append(
				$createParagraphNode().append(
					$createTextNode('see '),
					$createLinkNode('https://example.com').append($createTextNode('the docs'))
				),
				$createTableNodeWithDimensions(1, 2, false)
			);
		})
	);

	expect(json.root.children.map(({ type }) => type)).toEqual(['paragraph', 'a-table']);
});
