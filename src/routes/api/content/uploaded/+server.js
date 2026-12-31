import { error } from '@sveltejs/kit';
import prisma from '#lib/prisma.server.js';
import { ForbiddenError } from '#lib/errors/Forbidden.js';
import { contentUploadActivities } from '#lib/db/activity/create.js';
import { emitActivity } from '#lib/db/activity/emit.js';
import { checkUpload } from '#lib/s3/checkUpload.server.js';

/**
 * Used to let the server know files has been successfully uploaded by the user.
 */
export async function POST({ request, locals }) {
	const { isBlocked, auth } = locals;

	if (isBlocked) {
		return ForbiddenError();
	}

	const session = await auth();
	if (!session?.user?.id || !session?.user?.name) {
		return ForbiddenError();
	}

	const authorId = session.user.id;

	/** @type {unknown} */
	const ids = await request.json();

	if (!Array.isArray(ids) || !ids.every((id) => typeof id === 'string')) {
		return error(400, 'Body must be an array of content ids.');
	}

	const pending = await prisma.content.findMany({
		where: { id: { in: ids }, authorId, activities: { none: {} } },
		select: { id: true, hash: true, contentType: true },
	});

	const results = await Promise.all(
		pending.map(async (content) => ({ id: content.id, ...(await checkUpload(content)) }))
	);
	const uploadedIds = results.filter(({ type }) => type === 'ok').map(({ id }) => id);
	const refused = results
		.filter(({ type }) => type === 'refused')
		.map(({ id, message }) => ({ id, message }));

	if (!uploadedIds.length) {
		return Response.json({ activities: [], refused });
	}

	const created = await prisma.activity.createManyAndReturn({
		data: await contentUploadActivities(prisma, { authorId, ids: uploadedIds }),
		select: { id: true },
	});

	await emitActivity({ id: { in: created.map(({ id }) => id) } });

	return Response.json({ activities: created, refused });
}
