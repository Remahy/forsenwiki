import { STATIC_DOMAIN } from '#lib/environment/environment.js';
import { loadContent } from '#lib/utils/indexedDb/content.js';
import { confirmUploads, deleteContent, uploadContent } from '#lib/api/content/index.js';
import { createFileUploadObject } from '#lib/components/editor/utils/fileUploadObject.js';
import {
	addNewUploaded,
	removeUploaded,
	setUploading,
} from '#lib/components/uploadingContentModalGlobals.svelte.js';
import { getUniqueImageHashes } from '#lib/components/editor/utils/getImages.js';
import { UploadRefusedError } from '#lib/errors/UploadRefused.js';

/**
 * Without an `upload` the file is already in storage, and only has to be reported as uploaded.
 * @typedef {{ index: number, id: string, name: string, contentType: string, upload: { url: string, headers: Record<string, string> } | null }} UploadEntry
 */

/**
 * @param {LexicalEditor} editor
 * @param {string} id
 */
const getImages = async (editor, id) => {
	const imageSrcArr = getUniqueImageHashes(editor);

	/**
	 * @type {Array<ReturnType<createFileUploadObject>>}
	 */
	const foundImages = [];

	for (let index = 0; index < imageSrcArr.length; index++) {
		const src = imageSrcArr[index];

		// Find in indexedDB
		const content = await loadContent(id, src);

		if (!content) {
			// Probably uploaded.
			continue;
		}

		const { file, hash } = content;

		foundImages.push(createFileUploadObject(file, file.name, hash));
	}

	return Promise.all(foundImages);
};

/**
 * @param {string[]} ids
 * @returns {Promise<Array<{ id: string, message: string }>>}
 */
const confirm = async (ids) => {
	try {
		const res = await confirmUploads(ids);

		return res.ok ? (await res.json()).refused : [];
	} catch (err) {
		console.error(err);

		return [];
	}
};

/**
 * @param {UploadEntry} entry
 * @param {File} file
 */
const putFile = async ({ id, name, upload }, file) => {
	if (!upload) {
		return;
	}

	try {
		const res = await fetch(upload.url, {
			method: 'PUT',
			headers: upload.headers,
			body: file,
		});

		if (!res.ok) {
			throw UploadRefusedError(name, res);
		}
	} catch (err) {
		deleteContent(id);
		throw err;
	}
};

/**
 * @param {Array<FileUpload & { file: File }>} contentToUpload
 * @param {{ shouldConfirm?: boolean }} [options]
 */
const uploadContentHandler = async (contentToUpload, { shouldConfirm = false } = {}) => {
	const presignRes = await uploadContent(contentToUpload);

	if (presignRes.status !== 200) {
		const errorJSON = await presignRes.json();

		let error;
		try {
			if (errorJSON.message === 'Internal Error') {
				throw new Error(errorJSON.message);
			}

			const parsedMessage = JSON.parse(errorJSON.message);

			/**
			 * @type {Array<{ index: number, message: string }>}
			 */
			const errors = parsedMessage;

			if (errors[0].index === -1) {
				// -1 index means global error.
				error = errors[0].message;
			} else {
				error = errors.map(({ message }) => message).join('\n');
			}
		} catch (err) {
			// @ts-ignore
			error = `${presignRes.status}: ${errorJSON.message || err?.message || presignRes.statusText}`;
			console.error(err);
		}

		throw new Error(error);
	}

	/** @type {UploadEntry[]} */
	const entries = await presignRes.json();

	const uploads = entries.map(async (entry) => {
		const { index, id, name, contentType } = entry;
		const { file, hash } = contentToUpload[index];

		await putFile(entry, file);
		addNewUploaded({ id, url: `${STATIC_DOMAIN}/${hash}`, contentType, name });

		return id;
	});

	const uploadsRes = await Promise.allSettled(uploads);

	const successes = uploadsRes.filter((r) => r.status === 'fulfilled').map((r) => r.value);

	const refused = shouldConfirm && successes.length ? await confirm(successes) : [];
	refused.forEach(({ id }) => removeUploaded(id));

	const errors = uploadsRes.filter((r) => r.status === 'rejected').map((r) => r.reason);
	if (errors.length) {
		console.error(errors);
	}

	const messages = refused.map(({ id, message }) => {
		const name = entries.find((entry) => entry.id === id)?.name;

		return `"${name}" was refused: ${message}`;
	});

	if (errors.length) {
		messages.push('Error uploading new file contents.');
	}

	if (messages.length) {
		throw new Error(messages.join('\n'));
	}

	return successes;
};

/**
 * @param {LexicalEditor} editor
 * @param {string} id
 */
export const uploadImages = async (editor, id) => {
	const imagesToUpload = await getImages(editor, id);

	setUploading(imagesToUpload.length);

	if (!imagesToUpload.length) {
		return null;
	}

	return uploadContentHandler(imagesToUpload);
};

/**
 * @param {(FileUpload & { file: File; })[]} filesToUpload
 */
export const uploadFiles = async (filesToUpload) => {
	setUploading(filesToUpload.length);

	if (!filesToUpload.length) {
		return true;
	}

	return uploadContentHandler(filesToUpload, { shouldConfirm: true });
};
