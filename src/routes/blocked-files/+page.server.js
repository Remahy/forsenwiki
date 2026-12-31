import { ForbiddenError } from '#lib/errors/Forbidden.js';
import prisma from '#lib/prisma.server.js';

export async function load({ locals }) {
	const session = await locals.auth();

	if (!locals.isModerator || !session?.user?.id) {
		return ForbiddenError();
	}

	return {
		blockedFiles: await prisma.blockedFile.findMany({
			orderBy: { createdTimestamp: 'desc' },
			select: {
				hash: true,
				reason: true,
				createdTimestamp: true,
				blockedBy: { select: { id: true, name: true } },
			},
		}),
	};
}
