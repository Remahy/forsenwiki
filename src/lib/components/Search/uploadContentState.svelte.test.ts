import { afterEach, expect, test, vi } from 'vitest';

import { validateContent } from '#lib/api/content/index.js';
import { uploadFiles } from '#lib/s3/uploadContentHandlers.js';
import { handleNewFile } from '../editor/utils/handleNewFile';
import { handleNewImage } from '../editor/utils/handleNewImage';
import {
	addFilesToUpload,
	handleUploadContentSubmit,
	resetUploadContentState,
	uploadContentState,
} from './uploadContentState.svelte.js';

const read = vi.hoisted(() => async (file: File, linkType = 'external') => ({
	linkType,
	file,
	hash: file.name,
	name: file.name,
}));

vi.mock('../editor/utils/handleNewImage', () => ({ handleNewImage: vi.fn(read) }));
vi.mock('../editor/utils/handleNewFile', () => ({ handleNewFile: vi.fn(read) }));
vi.mock('#lib/s3/pageLimits.js', async () => {
	const { LIMITS } = await import('#lib/s3/limits.server.js');
	return { getPageLimits: () => LIMITS };
});
vi.mock('#lib/s3/uploadContentHandlers.js', () => ({ uploadFiles: vi.fn() }));
vi.mock('#lib/api/content/index.js', () => ({ validateContent: vi.fn() }));
vi.mock('../editor/utils/fileUploadObject', () => ({ createFileUploadObject: vi.fn() }));

afterEach(() => {
	resetUploadContentState();
	vi.clearAllMocks();
});

const file = (name: string, type: string) => new File(['x'], name, { type });

test('images are read as images, other files as files, both with whether a moderator uploads', async () => {
	const image = file('forsen.png', 'image/png');
	const video = file('forsen.mp4', 'video/mp4');

	await addFilesToUpload([image, video], true);

	expect(handleNewImage).toHaveBeenCalledExactlyOnceWith(image, true);
	expect(handleNewFile).toHaveBeenCalledExactlyOnceWith(video, true);
	expect(uploadContentState.content.map(({ name }) => name)).toEqual(['forsen.png', 'forsen.mp4']);
});

test('documents are added even if the browser does not know their type', async () => {
	await addFilesToUpload(
		[file('forsen.md', ''), file('votes.csv', 'application/vnd.ms-excel')],
		false
	);

	expect(uploadContentState.content.map(({ name }) => name)).toEqual(['forsen.md', 'votes.csv']);
	expect(uploadContentState.error).toBe('');
});

test('duplicates are not added, unsupported files are named', async () => {
	await addFilesToUpload(
		[
			file('forsen.png', 'image/png'),
			file('forsen.png', 'image/png'),
			file('forsen.exe', 'application/x-msdownload'),
		],
		false
	);

	expect(uploadContentState.content.map(({ name }) => name)).toEqual(['forsen.png']);
	expect(uploadContentState.error).toBe('"forsen.exe": Unsupported file type.\n');
});

test('every file that fails is named, the others are added', async () => {
	const log = vi.spyOn(console, 'error').mockReturnValue();
	vi.mocked(handleNewImage).mockRejectedValueOnce(new Error('Image is invalid.'));
	vi.mocked(handleNewFile).mockRejectedValueOnce(new Error('File size too large!'));

	await addFilesToUpload(
		[
			file('broken.png', 'image/png'),
			file('long.mp4', 'video/mp4'),
			file('forsen.png', 'image/png'),
		],
		false
	);

	expect(uploadContentState.error).toBe(
		'"broken.png": Image is invalid.\n"long.mp4": File size too large!\n'
	);
	expect(uploadContentState.content.map(({ name }) => name)).toEqual(['forsen.png']);
	log.mockRestore();
});

test('files already uploaded are named in the message instead', async () => {
	vi.mocked(handleNewFile).mockImplementationOnce(async (f) => ({
		linkType: 'internal',
		src: f.name,
		hash: f.name,
		name: 'Forsen speedrun',
	}));

	await addFilesToUpload([file('run.mp4', 'video/mp4')], false);

	expect(uploadContentState.content).toEqual([]);
	expect(uploadContentState.error.trim()).toBe(
		'Video "run.mp4" already exists as "Forsen speedrun".'
	);
});

test('the reason the server refuses a file is shown', async () => {
	const message = 'Someone else is uploading "forsen.mp4". Try again in 12 minutes.';
	vi.mocked(validateContent).mockResolvedValueOnce(
		Response.json({ message: JSON.stringify([{ index: 0, message }]) }, { status: 400 })
	);

	await addFilesToUpload([file('forsen.mp4', 'video/mp4')], false);
	await handleUploadContentSubmit();

	expect(uploadContentState.error).toBe(message);
	expect(uploadContentState.isLoading).toBe(false);
	expect(uploadFiles).not.toHaveBeenCalled();
});
