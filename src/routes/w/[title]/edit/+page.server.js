import { error, redirect } from '@sveltejs/kit';
import { sanitizeTitle } from '#lib/components/editor/utils/sanitizeTitle.js';
import { _getYPostUpdate } from '../../../api/post/read/[title]/+server';
import { isSystem } from '#lib/utils/isSystem.js';
import { getContentIdFromTitle } from '#lib/utils/contentTitle.js';
import { Y_POST_TYPES } from '#lib/constants/constants.js';
import { getPostType } from '#lib/postTypes.js';
import { getDescriptionPost } from '#lib/db/content/description.js';
import prisma from '#lib/prisma.server.js';

/** @param {string} contentId */
const readUnsavedDescription = async (contentId) => {
	const content = await prisma.content.findUnique({
		where: { id: contentId },
		select: { id: true, name: true },
	});

	if (!content) {
		return error(404, 'Not found');
	}

	return {
		...getDescriptionPost(content),
		/** @type {Array<{ isSystem: boolean, toPostId: string }>} */
		outRelations: [{ isSystem: true, toPostId: Y_POST_TYPES.CONTENT }],
	};
};

export async function load({ params, locals }) {
	const { banMessage } = locals;
	const { sanitized: title } = sanitizeTitle(params.title);
	const contentId = getContentIdFromTitle(title);

	try {
		const res = await _getYPostUpdate(title).catch(async (err) => {
			if (err === 404 && contentId) {
				return { post: await readUnsavedDescription(contentId), update: null };
			}

			throw err;
		});

		if (!res) {
			return error(404, 'Not found');
		}

		if (isSystem(res.post)) {
			return error(400, 'This is a system post that cannot be edited.');
		}

		const type = getPostType(res.post.outRelations);

		if (res.update) {
			return { ...res, type, banMessage, initialUpdate: null };
		}

		const { default: initialUpdate } = await import('#lib/worker/initialUpdate/index.js');

		return { ...res, type, banMessage, initialUpdate: await initialUpdate(type) };
	} catch (err) {
		if (err === 404) {
			const post = await prisma.yPost.findUnique({ where: { id: title }, select: { title: true } });

			if (post) {
				return redirect(302, `/w/${post.title}/edit`);
			}
		}

		if (typeof err === 'number') {
			return error(err);
		}

		throw err;
	}
}
