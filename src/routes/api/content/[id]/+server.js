import { error, json } from '@sveltejs/kit';
import { invalidateFileCache } from '$lib/cloudflare.server';
import prisma from '$lib/prisma.server';
import { ForbiddenError } from '$lib/errors/Forbidden';
import { deleteContent } from '$lib/db/content/delete';
import { CONTENT_IN_USE, CONTENT_PROTECTED, LINK_CONTENT_TYPE } from '$lib/constants/content';
import { ErrorWithCode } from '$lib/errors/ErrorWithCode';
import { updateContentName } from '$lib/db/content/updateName';
import { storage } from '$lib/s3/storage.server';
import { emitActivity } from '$lib/db/activity/emit';
import { LinkRenameError } from '$lib/errors/LinkRename';

export async function GET({ params }) {
	const content = await prisma.content.findUnique({
		where: { id: params.id },
		select: { id: true, name: true },
	});

	if (!content) {
		return error(404);
	}

	return json(content);
}

export async function POST({ request, locals, params }) {
	const { isBlocked, isModerator, auth } = locals;

	if (isBlocked) {
		return ForbiddenError();
	}

	const session = await auth();
	if (!session?.user?.id || !session?.user?.name) {
		return ForbiddenError();
	}

	const { id } = params;

	const res = await prisma.content.findFirst({ where: { id } });

	if (!res) {
		return error(404);
	}

	const isAuthor = session.user.id === res.authorId;

	const isAllowed = isModerator || isAuthor;

	if (!isAllowed) {
		return ForbiddenError();
	}

	if (res.type === LINK_CONTENT_TYPE) {
		return LinkRenameError();
	}

	const { name } = await request.json();

	const { content, activity } = await updateContentName(id, name, session.user.id);

	if (activity) {
		await emitActivity({ id: activity.id });
	}

	return json(content);
}

export async function DELETE({ locals, params }) {
	const { isBlocked, isModerator, auth } = locals;

	if (isBlocked) {
		return ForbiddenError();
	}

	const session = await auth();

	if (!session?.user?.id || !session?.user?.name) {
		return ForbiddenError();
	}

	const { id } = params;

	const res = await prisma.content.findFirst({ where: { id } });

	if (!res) {
		return error(404);
	}

	const isAuthor = session.user.id === res.authorId;

	const isAllowed = isModerator || isAuthor;

	if (!isAllowed) {
		return ForbiddenError();
	}

	let deleteRes;
	try {
		deleteRes = await deleteContent(id, session.user.id);
	} catch (err) {
		if (err instanceof ErrorWithCode && err.code === CONTENT_IN_USE) {
			return error(409, err.message);
		}

		if (err instanceof ErrorWithCode && err.code === CONTENT_PROTECTED) {
			return error(403, err.message);
		}

		console.warn(err);
		return error(500);
	}

	try {
		if (res.type !== LINK_CONTENT_TYPE) {
			await storage?.delete(res.hash);
			await invalidateFileCache(res.hash);
		}
	} catch (err) {
		console.warn(err);
	}

	if (deleteRes.activity) {
		await emitActivity({ id: deleteRes.activity.id });
	}

	return json({ hash: deleteRes.content.hash, id: deleteRes.content.id });
}
