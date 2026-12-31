import { encodeYDocToUpdateV2ToBase64 } from '#lib/y/utils.js';

/**
 * @typedef {import('#lib/constants/constants.js').Y_POST_TYPES_VALUES} Y_POST_TYPES_VALUES
 */

const headers = new Headers({ 'content-type': 'application/json' });

/**
 * @param {object} Arg
 * @param {string} Arg.title
 * @param {Y_POST_TYPES_VALUES} Arg.type
 * @param {YDoc} Arg.yDoc
 * @param {string[]} [Arg.disclaimerTags]
 * @param {string[]} [Arg.allowMissingArticles]
 */
export const createPost = async ({
	title,
	type,
	yDoc,
	disclaimerTags = [],
	allowMissingArticles,
}) => {
	const encodedContent = encodeYDocToUpdateV2ToBase64(yDoc);

	/** @type {import('../../../routes/api/post/create/+server').CreateBody} */
	const createBody = { title, content: encodedContent, type, disclaimerTags, allowMissingArticles };
	const body = JSON.stringify(createBody);

	const { length } = new TextEncoder().encode(body);

	const TEN_MiB = 10 * 1024 * 1024;

	if (length > TEN_MiB) {
		const error = new Error(
			`Body of ${length} (~${(length / 1_048_576).toFixed(2)} MiB) exceeds limit of ${TEN_MiB} bytes (10 MiB). Refresh page & submit a smaller snippet of your article and add to it afterwards.`
		);
		throw error;
	}

	return fetch('/api/post/create', { method: 'POST', body, headers });
};

/**
 * @param {object} Arg
 * @param {string} Arg.postTitle
 * @param {YDoc} Arg.yDoc
 * @param {string | null} Arg.newTitle
 * @param {string[]} [Arg.disclaimerTags]
 * @param {string[]} [Arg.allowMissingArticles]
 */
export const updatePost = async ({
	postTitle,
	yDoc,
	newTitle,
	disclaimerTags,
	allowMissingArticles,
}) => {
	const encodedContent = encodeYDocToUpdateV2ToBase64(yDoc);

	/** @type {import('../../../routes/api/post/update/[title]/+server').UpdateBody} */
	const updateBody = {
		content: encodedContent,
		newTitle,
		disclaimerTags,
		allowMissingArticles,
		requireLatest: true,
	};
	const body = JSON.stringify(updateBody);

	return fetch(`/api/post/update/${postTitle}`, { method: 'POST', body, headers });
};

/**
 * @param {object} Arg
 * @param {string} Arg.postTitle
 */
export const readPost = ({ postTitle }) => {
	return fetch(`/api/post/read/${postTitle}`, { headers });
};

/**
 * A later page of the changed blocks between two versions.
 * @param {object} Arg
 * @param {string} Arg.postTitle
 * @param {string} Arg.toPostUpdateId
 * @param {string} Arg.fromPostUpdateId
 * @param {number} Arg.page
 */
export const readPostHistoryDiffPage = ({ postTitle, toPostUpdateId, fromPostUpdateId, page }) => {
	return fetch(
		`/api/post/read/${postTitle}/history/${toPostUpdateId}-${fromPostUpdateId}?page=${page}`,
		{ headers }
	);
};

/**
 * @param {string} title
 * @param {string} [name]
 */
export const getPostApiRequests = (title, name) =>
	['', 'authors', 'history', 'relations'].map((endpoint) => {
		const label = [name, endpoint, 'API request'].filter(Boolean).join(' ');

		return {
			label: label[0].toUpperCase() + label.slice(1),
			href: `/api/post/read/${title}${endpoint && `/${endpoint}`}`,
		};
	});
