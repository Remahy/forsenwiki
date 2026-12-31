import { error } from '@sveltejs/kit';
import prisma from '#lib/prisma.server.js';
import { ACCOUNT_URL } from '#lib/kappa.server.js';
import { SYSTEM } from '#lib/constants/constants.js';
import { LINK_CONTENT_TYPE } from '#lib/constants/content.js';

export async function load({ url, params }) {
	const { idOrName } = params;

	let user = await prisma.user.findUnique({
		where: { id: idOrName },
		select: {
			name: true,
			createdAt: true,
			image: true,
			permissions: { select: { type: true } },
			id: true,
		},
	});

	if (!user) {
		user = await prisma.user.findFirst({
			where: { name: idOrName },
			select: {
				name: true,
				createdAt: true,
				image: true,
				permissions: { select: { type: true } },
				id: true,
			},
		});
	}

	if (!user) {
		return error(404, 'User not found.');
	}

	const { id } = user;

	let stats = {
		editedArticles: 0,
		editedPosts: 0,
		uploadedContent: {
			total: 0,
			images: 0,
			videos: 0,
			audio: 0,
			documents: 0,
		},
	};

	if (url.searchParams.has('noload')) {
		return { stats, user, accountUrl: ACCOUNT_URL };
	}

	if (id !== SYSTEM) {
		const isEditedByUser = { postUpdates: { some: { metadata: { userId: id } } } };

		stats.editedArticles = await prisma.yPost.count({
			where: { ...isEditedByUser, contentId: null },
		});
		stats.editedPosts = await prisma.yPost.count({ where: isEditedByUser });

		stats.uploadedContent = {
			total: await prisma.content.count({
				where: { authorId: id, OR: [{ type: null }, { type: { not: LINK_CONTENT_TYPE } }] },
			}),
			images: await prisma.content.count({
				where: { authorId: id, type: 'image' },
			}),
			videos: await prisma.content.count({
				where: { authorId: id, type: 'video' },
			}),
			audio: await prisma.content.count({
				where: { authorId: id, type: 'audio' },
			}),
			documents: await prisma.content.count({
				where: { authorId: id, type: 'document' },
			}),
		};
	}

	return { stats, user, accountUrl: ACCOUNT_URL };
}
