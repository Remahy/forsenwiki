export const Y_POST_TYPES = /** @type {const} */ ({
	ARTICLE: 'article',
	BIO: 'bio',
});

export const AVAILABLE_Y_POST_TYPES = Object.values(Y_POST_TYPES);

/**
 * @typedef {keyof typeof Y_POST_TYPES} Y_POST_TYPES_KEYS
 * @typedef {typeof Y_POST_TYPES[Y_POST_TYPES_KEYS]} Y_POST_TYPES_VALUES
 */

export const DISCLAIMER_TAGS = /** @type {const} */ ({
	SATIRE: 'satire',
	NSFW: 'nsfw',
});

/** @type {string[]} */
export const AVAILABLE_DISCLAIMER_TAGS = Object.values(DISCLAIMER_TAGS);

/** @type {Record<string, string>} */
export const DISCLAIMER_TAG_LABELS = {
	[DISCLAIMER_TAGS.SATIRE]: 'Satire',
	[DISCLAIMER_TAGS.NSFW]: 'NSFW',
};

export const SYSTEM = 'system';

export const EDITOR_IS_EDITABLE = true;
export const EDITOR_IS_READONLY = false;

export const WIKI_PATH = '/w/';
export const CONTENT_PATH = '/content/';

/** A content's description is titled this followed by the content's id. */
export const CONTENT_TITLE_PREFIX = 'content:';
