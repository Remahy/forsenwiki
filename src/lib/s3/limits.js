/**
 * @typedef {typeof import('./limits.server.js').LIMITS} UploadLimits
 * @typedef {'image' | 'audio' | 'video' | 'document'} MimetypeType
 */

/** @type {MimetypeType[]} */
export const FILE_TYPES = ['image', 'audio', 'video', 'document'];

/**
 * @param {UploadLimits | null} limits
 * @param {string} contentType
 */
export const getType = (limits, contentType) =>
	FILE_TYPES.find((type) => limits?.[type].types.includes(contentType));

// Some computers don't know these, or call them something else, such as a .csv "Excel".
/** @type {Record<string, string>} */
const DOCUMENT_TYPES = {
	txt: 'text/plain',
	csv: 'text/csv',
	md: 'text/markdown',
	markdown: 'text/markdown',
	vtt: 'text/vtt',
	docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

/**
 * What the browser says a file is. The server looks at the content instead.
 * @param {UploadLimits | null} limits
 * @param {{ name: string, type: string }} file
 */
export const getFileType = (limits, { name, type }) =>
	getType(limits, type) ??
	getType(limits, DOCUMENT_TYPES[name.slice(name.lastIndexOf('.') + 1).toLowerCase()]);

/**
 * For the `accept` of a file input.
 * @param {UploadLimits} limits
 */
export const getAcceptedFiles = (limits) =>
	[
		...FILE_TYPES.flatMap((type) => limits[type].types),
		...Object.keys(DOCUMENT_TYPES)
			.filter((extension) => getType(limits, DOCUMENT_TYPES[extension]))
			.map((extension) => `.${extension}`),
	].join(', ');

/**
 * @param {UploadLimits} limits
 * @param {MimetypeType} type
 * @param {boolean} isModerator
 */
export const getMaxBytes = (limits, type, isModerator) =>
	isModerator ? limits.moderatorMaxBytes : limits[type].maxBytes;

/** @param {number} bytes */
export const formatMaxBytes = (bytes) =>
	bytes >= 1024 ** 3 ? `${bytes / 1024 ** 3} GiB` : `${bytes / 1024 ** 2} MiB`;
