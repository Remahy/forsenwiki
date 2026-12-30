// @vitest-environment node
// jsdom has its own Uint8Array, which file-type refuses.
import { expect, test, vi } from 'vitest';

import { getFileInfo } from './checkFile.server';

// Loads its model from the internet.
vi.mock('magika/node', async (importOriginal) => {
	const { MagikaNode } = await importOriginal<typeof import('magika/node')>();

	vi.spyOn(MagikaNode, 'create').mockResolvedValue({
		identifyBytes: async () => ({
			status: 'ok',
			prediction: { score: 1, output: { label: 'txt' }, scores_map: { txt: 1 } },
		}),
	} as never);

	return { MagikaNode };
});

const PNG = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
	'base64'
);

test('only what recognized the file is saved with it', async () => {
	expect(await getFileInfo(new Uint8Array(PNG))).toMatchObject({
		contentType: 'image/png',
		metadata: { mimetype: '{"source":"file-type"}' },
	});
	expect(await getFileInfo(new TextEncoder().encode('forsen'))).toEqual({
		type: 'document',
		contentType: 'text/plain',
		metadata: {
			mimetype: expect.stringMatching(/^\{"source":"magika","version":"standard_v\d+_\d+"\}$/),
		},
	});
});
