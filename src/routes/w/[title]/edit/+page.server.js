import { error, redirect } from '@sveltejs/kit';
import { sanitizeTitle } from '$lib/components/editor/utils/sanitizeTitle';
import { _getYPostUpdate } from '../../../api/post/read/[title]/+server';
import { isSystem } from '$lib/utils/isSystem';
import { getContentIdFromTitle, getContentTitle } from '$lib/utils/contentTitle';
import { Y_POST_TYPES } from '$lib/constants/constants';
import { getPostType } from '$lib/postTypes';
import prisma from '$lib/prisma.server';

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
		id: content.id,
		title: getContentTitle(content.id),
		rawTitle: content.name,
		contentId: content.id,
		/** @type {Array<{ isSystem: boolean, toPostId: string }>} */
		outRelations: [{ isSystem: true, toPostId: Y_POST_TYPES.CONTENT }],
	};
};

export async function load({ params }) {
	const { sanitized: title } = sanitizeTitle(params.title);
	const contentId = getContentIdFromTitle(title);

	try {
		const res = contentId
			? await _getYPostUpdate(title).catch(async (err) => {
					if (err !== 404) {
						throw err;
					}

					return { post: await readUnsavedDescription(contentId), update: null };
				})
			: await _getYPostUpdate(title);

		if (!res) {
			return error(404, 'Not found');
		}

		if (isSystem(res.post)) {
			return error(400, 'This is a system post that cannot be edited.');
		}

		const type = getPostType(res.post.outRelations);

		if (res.update) {
			return { ...res, type, initialUpdate: null };
		}

		const { default: initialUpdate } = await import('$lib/worker/initialUpdate');

		return { ...res, type, initialUpdate: await initialUpdate(type) };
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
