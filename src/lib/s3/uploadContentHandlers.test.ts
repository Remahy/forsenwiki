import { afterEach, expect, test, vi } from 'vitest';

import { confirmUploads, deleteContent, uploadContent } from '$lib/api/content';
import {
	addNewUploaded,
	removeUploaded,
} from '$lib/components/uploadingContentModalGlobals.svelte.js';
import { uploadFiles } from './uploadContentHandlers';

vi.mock('$lib/api/content', () => ({
	uploadContent: vi.fn(async () => ({
		status: 200,
		json: async () =>
			['accepted', 'refused'].map((id, index) => ({
				index,
				id,
				name: `${id}.png`,
				contentType: 'image/png',
				upload: {
					url: `https://storage.example/${id}`,
					headers: { 'content-type': 'image/png' },
				},
			})),
	})),
	confirmUploads: vi.fn(async () => Response.json({ activities: [], refused: [] })),
	deleteContent: vi.fn(async () => ({ ok: true })),
}));
vi.mock('$lib/components/uploadingContentModalGlobals.svelte.js', () => ({
	addNewUploaded: vi.fn(),
	removeUploaded: vi.fn(),
	setUploading: vi.fn(),
}));
vi.mock('$lib/utils/indexedDb/content', () => ({ loadContent: vi.fn() }));

afterEach(() => {
	vi.unstubAllGlobals();
	vi.clearAllMocks();
});

const file = (name: string) => ({
	name,
	mimetype: 'image/png',
	contentLength: 1,
	hash: 'a'.repeat(64),
	fileSnippet: 'AA==',
	file: new File(['x'], name),
});

test('a file storage refuses is deleted again, not confirmed or listed as uploaded', async () => {
	vi.stubGlobal(
		'fetch',
		vi.fn(async (url: string) =>
			url.endsWith('/refused')
				? { ok: false, status: 403, statusText: 'Forbidden' }
				: { ok: true, status: 200, statusText: 'OK' }
		)
	);

	await expect(uploadFiles([file('accepted.png'), file('refused.png')])).rejects.toThrow();

	expect(fetch).toHaveBeenCalledWith('https://storage.example/accepted', {
		method: 'PUT',
		headers: { 'content-type': 'image/png' },
		body: expect.any(File),
	});
	expect(deleteContent).toHaveBeenCalledExactlyOnceWith('refused');
	expect(confirmUploads).toHaveBeenCalledExactlyOnceWith(['accepted']);
	expect(addNewUploaded).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({ id: 'accepted' })
	);
});

test('a file the server refuses after the upload is named with the reason, and not listed as uploaded', async () => {
	vi.stubGlobal(
		'fetch',
		vi.fn(async () => ({ ok: true, status: 200, statusText: 'OK' }))
	);
	vi.mocked(confirmUploads).mockResolvedValueOnce(
		Response.json({
			activities: [{ id: 'activity' }],
			refused: [{ id: 'refused', message: 'The file is image/gif, not image/png.' }],
		})
	);

	await expect(uploadFiles([file('accepted.png'), file('refused.png')])).rejects.toThrow(
		'"refused.png" was refused: The file is image/gif, not image/png.'
	);

	expect(removeUploaded).toHaveBeenCalledExactlyOnceWith('refused');
	expect(deleteContent).not.toHaveBeenCalled();
});

test('a file that is already in storage is only reported as uploaded', async () => {
	vi.stubGlobal('fetch', vi.fn());
	vi.mocked(uploadContent).mockResolvedValueOnce(
		Response.json([
			{
				index: 0,
				id: 'stored',
				name: 'stored.png',
				contentType: 'image/png',
				upload: null,
			},
		])
	);

	expect(await uploadFiles([file('stored.png')])).toEqual(['stored']);

	expect(fetch).not.toHaveBeenCalled();
	expect(addNewUploaded).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'stored' }));
	expect(confirmUploads).toHaveBeenCalledExactlyOnceWith(['stored']);
});
