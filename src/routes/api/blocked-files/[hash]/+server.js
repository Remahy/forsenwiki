import { error } from '@sveltejs/kit';
import { ForbiddenError } from '#lib/errors/Forbidden.js';
import prisma from '#lib/prisma.server.js';

export async function DELETE({ locals, params }) {
	const { isModerator, auth } = locals;
	const session = await auth();

	if (!isModerator || !session?.user?.id) {
		return ForbiddenError();
	}

	const { hash } = params;
	const { count } = await prisma.blockedFile.deleteMany({ where: { hash } });

	return count ? Response.json({ hash }) : error(404);
}
