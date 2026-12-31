import { redirect } from '@sveltejs/kit';

import prisma from '#lib/prisma.server.js';

function unluckyRedirect() {
	return redirect(307, '/');
}

export async function load() {
	/**
	 * @type {string}
	 */
	let randomURL;

	if (Math.random() >= 0.1) {
		/**
		 * @type {[Prisma.YPost]}
		 */
		// DO NOT pass in or accept user input here
		const [randomPost] =
			await prisma.$queryRaw`SELECT * FROM "YPost" WHERE "contentId" IS NULL ORDER BY RANDOM() LIMIT 1;`;

		randomURL = `/w/${randomPost.title}?random`;
	} else {
		/**
		 * @type {[Prisma.Content]}
		 */
		// DO NOT pass in or accept user input here
		const [randomContent] =
			await prisma.$queryRaw`SELECT * FROM "Content" ORDER BY RANDOM() LIMIT 1;`;

		if (!randomContent) {
			return unluckyRedirect();
		}

		randomURL = `/content/${randomContent.id}?random`;
	}

	return redirect(307, randomURL);
}
