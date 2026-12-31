import { AVAILABLE_Y_POST_TYPES, Y_POST_TYPES } from '#lib/constants/constants.js';
import { isContentTitle } from '#lib/utils/contentTitle.js';

/**
 * @typedef {import('#lib/constants/constants.js').Y_POST_TYPES_VALUES} PostType
 * @typedef {{
 *   name: string,
 *   pageName: string,
 *   getLabel: (rawTitle: string) => string,
 * }} PostTypeView
 */

/**
 * Posts from before the types were tagged are articles.
 * @param {Array<{ isSystem: boolean, toPostId: string }>} outRelations
 * @returns {PostType}
 */
export const getPostType = (outRelations) =>
	/** @type {PostType | undefined} */ (
		outRelations.find(
			({ isSystem, toPostId }) =>
				isSystem && AVAILABLE_Y_POST_TYPES.includes(/** @type {PostType} */ (toPostId))
		)?.toPostId
	) ?? Y_POST_TYPES.ARTICLE;

/**
 * @param {string} title
 * @returns {PostType}
 */
export const getPostTypeFromTitle = (title) =>
	isContentTitle(title) ? Y_POST_TYPES.CONTENT : Y_POST_TYPES.ARTICLE;

/** @type {Record<PostType, PostTypeView>} */
export const POST_TYPE_VIEWS = {
	[Y_POST_TYPES.ARTICLE]: {
		name: 'article',
		pageName: 'article',
		getLabel: (rawTitle) => rawTitle,
	},
	[Y_POST_TYPES.BIO]: {
		name: 'bio',
		pageName: 'bio',
		getLabel: (rawTitle) => rawTitle,
	},
	[Y_POST_TYPES.CONTENT]: {
		name: 'description',
		pageName: 'content',
		getLabel: (rawTitle) => `Content: ${rawTitle}`,
	},
};

/** @param {string} title */
export const getPostView = (title) => POST_TYPE_VIEWS[getPostTypeFromTitle(title)];
