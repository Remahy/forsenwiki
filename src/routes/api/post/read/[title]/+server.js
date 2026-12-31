import { error } from '@sveltejs/kit';
import { readYPostsByIds, readYPostByTitle, readYPostUpdatesByTitle } from '#lib/db/post/read.js';
import { yPostUpdatesV2ToBase64 } from '#lib/y/utils.js';
import { getCurrentRows, LEXICAL_Y } from '#lib/y/rows.js';
import { upsertHTML } from '#lib/db/post/html.js';
import { updateToHTML } from '#lib/lexical/updateToHTML.js';
import { toSafeJSON } from '#lib/utils/json.js';
import { sanitizeTitle } from '#lib/components/editor/utils/sanitizeTitle.js';

/**
 * @param {string} title
 * @throws {number}
 */
const readArticle = async (title) => {
	const post = await readYPostUpdatesByTitle(title);

	if (!post) {
		throw 404;
	}

	// Important: We're destructuring away postUpdates to make sure we don't return it.
	const { postUpdates, ..._post } = post;

	const rows = getCurrentRows(postUpdates);

	return {
		post: { ..._post, originalAuthorId: postUpdates[0]?.metadata.userId ?? null },
		// System posts have no content.
		update: rows.length ? yPostUpdatesV2ToBase64(rows) : null,
	};
};

/**
 * @param {string} title
 * @throws {number}
 */
export const _getYPostByTitle = async (title) => {
	const { post, update } = await readArticle(title);

	return { ...post, update };
};

/**
 * @param {string} title
 */
export const _getYPostUpdate = async (title) => {
	const { update, ...post } = await _getYPostByTitle(title);

	return { post, update };
};

/**
 * @param {string} title
 * @param {boolean} [shouldCacheBust]
 */
export const _getYPostHTML = async (title, shouldCacheBust) => {
	try {
		const yPost = await readYPostByTitle(title);

		if (yPost?.html?.content && !shouldCacheBust) {
			return {
				post: { ...yPost, html: undefined },
				html: yPost.html.content,
				text: yPost.html.text,
				image: yPost.html.image,
			};
		}
	} catch (err) {
		if (typeof err === 'number') {
			return error(err);
		}

		throw err;
	}

	const res = await _renderYPostHTML(title);

	if (res.html !== null) {
		Promise.resolve(
			upsertHTML(res.post.id, { content: res.html, text: res.text, image: res.image })
		);
	}

	return res;
};

/**
 * @param {{ isSystem: boolean, toPostId: string, toPost: { title: string } }[]} outRelations
 */
const linkedTitles = (outRelations) => {
	const links = outRelations.filter(({ isSystem }) => !isSystem);

	if (!links.length) {
		return;
	}

	return Object.fromEntries(links.map(({ toPostId, toPost }) => [toPostId, toPost.title]));
};

/**
 * @param {string} title
 * @throws {number}
 */
export const _renderYPostHTML = async (title) => {
	const { post, update } = await readArticle(title);

	if (!update) {
		return { post, html: null, text: null, image: null };
	}

	// The rows keep the title a link had when its article was last saved.
	const { html, text, image } = await updateToHTML(
		update,
		LEXICAL_Y,
		linkedTitles(post.outRelations)
	);

	return { post, html, text, image };
};

/**
 * @param {string[]} ids
 */
export const _getYPostsByIds = (ids) => {
	return readYPostsByIds(ids);
};

export async function GET({ params }) {
	const { sanitized: title } = sanitizeTitle(params.title);

	try {
		const res = await _getYPostHTML(title);

		return Response.json(toSafeJSON(res));
	} catch (err) {
		if (typeof err === 'number') {
			return error(err);
		}

		throw err;
	}
}
