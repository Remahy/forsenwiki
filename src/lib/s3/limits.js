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
