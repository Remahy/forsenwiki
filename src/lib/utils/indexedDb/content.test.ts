import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';

import { loadContent, resetContent, saveContent } from './content';

test('a draft can be deleted after its images were saved and shown', async () => {
	URL.createObjectURL = () => 'blob:image';

	await saveContent('article', 'hash', new File(['a'], 'forsen.png'));
	expect(await loadContent('article', 'hash')).toMatchObject({ hash: 'hash', url: 'blob:image' });

	expect(await resetContent('article')).toBe(true);
	expect(await indexedDB.databases()).toEqual([]);
});
