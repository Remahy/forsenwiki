import { GOATCOUNTER_API_KEY, GOATCOUNTER_DISABLED } from '$app/env/private';
import prisma from '#lib/prisma.server.js';
import { getPopularArticles } from '#lib/goatcounter.server.js';
import { Y_POST_TYPES } from '#lib/constants/constants.js';
import { readMostLinkedArticles } from '#lib/db/post/read.js';

/**
 * @typedef {{ rawTitle: string, title: string, createdTimestamp: string, author: string | null, authorId: string | null }} LatestArticle
 * @typedef {import('#lib/goatcounter.server.js').GoatCounterHit} GoatCounterHit
 * @typedef {import('#lib/db/post/read.js').MostLinkedArticle} MostLinkedArticle
 */

/** @type {{
 *	latestArticles: LatestArticle[],
 *	popularArticles: GoatCounterHit[],
 *	mostLinkedArticles: MostLinkedArticle[]
 * }} */
let cache = { latestArticles: [], popularArticles: [], mostLinkedArticles: [] };
let lastCacheUpdate = Date.now() - 1_800_000;

const getLatest = async () => {
	if (Date.now() - lastCacheUpdate < 1_800_000) {
		return cache;
	}

	/** @type {GoatCounterHit[]} */
	let popularArticles = [];

	try {
		popularArticles = await getPopularArticles(20);
	} catch (err) {
		if (GOATCOUNTER_API_KEY && !GOATCOUNTER_DISABLED) {
			console.error(err);
		}
	}

	const yPostsLatest = prisma.yPost.findMany({
		where: {
			outRelations: {
				some: {
					isSystem: true,
					toPostId: Y_POST_TYPES.ARTICLE,
				},
			},
		},
		select: {
			rawTitle: true,
			title: true,
			createdTimestamp: true,
			postUpdates: {
				select: {
					metadata: {
						select: {
							user: {
								select: {
									name: true,
									id: true,
								},
							},
						},
					},
				},
				take: 1,
				orderBy: {
					createdTimestamp: 'asc',
				},
			},
		},
		orderBy: {
			createdTimestamp: 'desc',
		},
		take: 20,
	});

	// Enough for every piece of the globe.
	const mostLinked = readMostLinkedArticles(18);

	const [rawLatestArticles, mostLinkedArticles] = await Promise.all([yPostsLatest, mostLinked]);

	const latestArticles = rawLatestArticles.map((post) => ({
		rawTitle: post.rawTitle,
		title: post.title,
		createdTimestamp: post.createdTimestamp.toString(),
		author: post.postUpdates[0].metadata.user.name,
		authorId: post.postUpdates[0].metadata.user.id,
	}));

	cache = {
		latestArticles,
		popularArticles,
		mostLinkedArticles,
	};
	lastCacheUpdate = Date.now();

	return cache;
};

export async function load() {
	return { ...(await getLatest()), globeSeed: Math.random() };
}
