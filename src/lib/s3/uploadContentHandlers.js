import { STATIC_DOMAIN } from '$lib/environment/environment';
import { loadContent } from '$lib/utils/indexedDb/content';
import { confirmUploads, deleteContent, uploadContent } from '$lib/api/content';
import { createFileUploadObject } from '$lib/components/editor/utils/fileUploadObject';
import {
	addNewUploaded,
	removeUploaded,
	setUploading,
} from '$lib/components/uploadingContentModalGlobals.svelte.js';
import { getUniqueImageHashes } from '$lib/components/editor/utils/getImages';
import { UploadRefusedError } from '$lib/errors/UploadRefused';

/**
 * https://stackoverflow.com/a/41797377
 * @param {string} hexstring
 */
function hexToBase64(hexstring) {
	return btoa(
		// @ts-ignore
		hexstring
			.match(/\w{2}/g)
			.map(function (a) {
				return String.fromCharCode(parseInt(a, 16));
			})
			.join('')
	);
}

/**
 * @param {string} contentType
 * @param {string} hash
 * @param {{ [x: string]: string }} metadata
 */
const headers = (contentType, hash, metadata) => {
	const headers = new Headers({
		'content-type': contentType,
		'x-amz-checksum-sha256': hexToBase64(hash),
	});

	const metadataArr = Object.entries(metadata);

	for (let index = 0; index < metadataArr.length; index++) {
		const [key, value] = metadataArr[index];

		headers.set(`x-amz-meta-${key}`, value);
	}

	return headers;
};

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
 * @param {{ url: string | null, contentType: string, name: string, metadata: { id: string } }} presignEntry
 * @param {{ file: File, hash: string }} upload
 */
const putFile = async ({ url, contentType, name, metadata }, { file, hash }) => {
	// An earlier try already got it into storage.
	if (!url) {
		return;
	}

	try {
		const res = await fetch(url, {
			method: 'PUT',
			headers: headers(contentType, hash, metadata),
			body: file,
		});

		if (!res.ok) {
			throw UploadRefusedError(name, res);
		}
	} catch (err) {
		deleteContent(metadata.id);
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

	/**
	 * @type {Array<{ index: number, url: string | null, contentType: string, name: string, metadata: { id: string } }>}
	 */
	const presignedURLs = await presignRes.json();

	const uploads = [];
	for (let index = 0; index < presignedURLs.length; index++) {
		const presignEntry = presignedURLs[index];

		const upload = contentToUpload[presignEntry.index];

		uploads.push(
			putFile(presignEntry, upload).then(() => {
				addNewUploaded({
					id: presignEntry.metadata.id,
					url: `${STATIC_DOMAIN}/${upload.hash}`,
					contentType: presignEntry.contentType,
					name: presignEntry.name,
				});

				return presignEntry.metadata.id;
			})
		);
	}

	const uploadsRes = await Promise.allSettled(uploads);

	const successes = uploadsRes.filter((r) => r.status === 'fulfilled').map((r) => r.value);

	const refused = shouldConfirm && successes.length ? await confirm(successes) : [];
	refused.forEach(({ id }) => removeUploaded(id));

	const errors = uploadsRes.filter((r) => r.status === 'rejected').map((r) => r.reason);
	if (errors.length) {
		console.error(errors);
	}

	const messages = refused.map(({ id, message }) => {
		const name = presignedURLs.find(({ metadata }) => metadata.id === id)?.name;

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
