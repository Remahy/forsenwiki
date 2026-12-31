import { validateContent } from '#lib/api/content/index.js';
import { getFileType } from '#lib/s3/limits.js';
import { getPageLimits } from '#lib/s3/pageLimits.js';
import { handleNewImage } from '../editor/utils/handleNewImage';
import { handleNewFile } from '../editor/utils/handleNewFile';
import { uploadFiles } from '#lib/s3/uploadContentHandlers.js';
import { createFileUploadObject } from '../editor/utils/fileUploadObject';
import UploadingContentModal from '../UploadingContentModal.svelte';
import { uploadModal } from '#lib/stores/modal.js';

/**
 * @type {{
 * content: Array<{ file: File, hash: string, name: string, type: string }>
 * isLoading: boolean,
 * error: string,
 * }}
 */
export const uploadContentState = $state({
	content: [],
	isLoading: false,
	error: '',
});

export const resetUploadContentState = () => {
	uploadContentState.content = [];
	uploadContentState.isLoading = false;
	uploadContentState.error = '';
};

const LABELS = { image: 'Image', audio: 'Audio', video: 'Video', document: 'Document' };

/**
 * @param {ArrayLike<File>} files
 * @param {boolean} isModerator
 */
export const addFilesToUpload = async (files, isModerator) => {
	for (let index = 0; index < files.length; index++) {
		const file = files[index];
		const type = getFileType(getPageLimits(), file);

		if (!type) {
			uploadContentState.error += `"${file.name}": Unsupported file type.\n`;
			continue;
		}

		try {
			const data =
				type === 'image'
					? await handleNewImage(file, isModerator)
					: await handleNewFile(file, isModerator);

			if (data.linkType === 'internal') {
				uploadContentState.error += `${LABELS[type]} "${file.name}" already exists as "${data.name}".\n`;
			} else if (data.file && !uploadContentState.content.some(({ hash }) => hash === data.hash)) {
				// @ts-ignore
				uploadContentState.content.push(data);
			}
		} catch (err) {
			console.error(err);
			const message = (err instanceof Error && err.message) || 'Something went wrong.';
			uploadContentState.error += `"${file.name}": ${message}\n`;
		}
	}
};

export const handleUploadContentSubmit = async () => {
	uploadContentState.isLoading = true;
	const filesToUpload = [];

	for (let index = 0; index < uploadContentState.content.length; index++) {
		const entry = uploadContentState.content[index];

		let fileUploadObject;
		try {
			fileUploadObject = await createFileUploadObject(entry.file, entry.name, entry.hash);

			const res = await validateContent([fileUploadObject]);

			const { status } = res;

			if (status !== 200) {
				const errorJSON = await res.json();
				const parsedMessage = JSON.parse(errorJSON.message);

				/**
				 * @type {Array<{ index: number, message: string }>}
				 */
				const errors = parsedMessage;

				if (errors[0].index === -1) {
					// -1 index means global error.
					uploadContentState.error = errors[0].message;
				} else {
					uploadContentState.error = errors.map(({ message }) => message).join('\n');
				}

				uploadContentState.isLoading = false;
				return;
			}

			filesToUpload.push(fileUploadObject);
		} catch (err) {
			console.error(err);
			uploadContentState.error = 'Something went wrong. Check console for more information.';
			uploadContentState.isLoading = false;
			return;
		}
	}

	uploadModal.set({ isOpen: true, component: UploadingContentModal, closable: true });

	try {
		await uploadFiles(filesToUpload);
	} catch (err) {
		console.error(err);
		uploadContentState.error = err?.toString() || 'Something went wrong uploading files.';
		uploadModal.update((current) => {
			current.isOpen = false;
			return current;
		});
	} finally {
		uploadContentState.isLoading = false;
	}
};
