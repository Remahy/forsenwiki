import prisma from '$lib/prisma.server';
import { error, redirect } from '@sveltejs/kit';
import { WIKI_LINK_HASH } from '$lib/constants/content.server';
import { USED_IN } from '$lib/db/content/usage';
import { readRelationsToYPostTitle } from '$lib/db/post/read';
import { getContentTitle } from '$lib/utils/contentTitle';
import { isUploadHash } from '$lib/utils/sha256';
import { toSnippet } from '$lib/utils/snippet';
import { getShouldCacheBustFromURL } from '$lib/utils/cacheBust';
import { AVAILABLE_DISCLAIMER_TAGS } from '$lib/constants/constants';
import { _getYPostHTML } from '../../api/post/read/[title]/+server';

export async function load({ params, url }) {
	const { id } = params;

	if (isUploadHash(id)) {
		const file = await prisma.content.findUnique({ where: { hash: id }, select: { id: true } });

		return file ? redirect(302, `/content/${file.id}`) : error(404, 'Not found');
	}

	const content = await prisma.content.findUnique({
		where: { id },
		include: {
			author: { select: { name: true, id: true } },
			usedIn: USED_IN,
			description: {
				select: {
					id: true,
					outRelations: {
						where: { isSystem: true, toPostId: { in: AVAILABLE_DISCLAIMER_TAGS } },
						select: { toPostId: true },
					},
				},
			},
		},
	});

	if (!content) {
		return error(404, 'Not found');
	}

	const { description, usedIn, ...result } = content;
	const descriptionTitle = getContentTitle(id);

	const [rendered, linkingPosts] = description
		? await Promise.all([
				_getYPostHTML(descriptionTitle, getShouldCacheBustFromURL(descriptionTitle, url)),
				readRelationsToYPostTitle(descriptionTitle),
			])
		: [null, []];

	return {
		result: {
			...result,
			usedIn: usedIn.filter(({ post }) => post.title !== descriptionTitle),
		},
		descriptionTitle,
		descriptionHTML: rendered?.html ?? null,
		descriptionText: rendered?.text ? toSnippet(rendered.text) : null,
		disclaimerTags: description?.outRelations.map(({ toPostId }) => toPostId) ?? [],
		linkingPosts,
		isWikiLink: content.hash === WIKI_LINK_HASH,
	};
}
