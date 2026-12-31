import { error } from '@sveltejs/kit';
import { MAX_BLOCK_REASON_LENGTH } from '#lib/constants/content.js';
import { emitActivity } from '#lib/db/activity/emit.js';
import { blockFile } from '#lib/db/blockedFile/block.js';
import { ForbiddenError } from '#lib/errors/Forbidden.js';
import { isUploadHash } from '#lib/utils/sha256.js';

export async function POST({ request, locals }) {
	const { isModerator, auth } = locals;
	const session = await auth();

	if (!isModerator || !session?.user?.id) {
		return ForbiddenError();
	}

	const { hash, reason } = await request.json();

	if (typeof hash !== 'string' || !isUploadHash(hash)) {
		return error(400, 'Only uploaded files can be blocked.');
	}

	if (typeof reason !== 'string' || !reason.trim() || reason.length > MAX_BLOCK_REASON_LENGTH) {
		return error(400, `A reason is required, at most ${MAX_BLOCK_REASON_LENGTH} characters long.`);
	}

	let deleted;

	try {
		deleted = await blockFile({ hash, reason: reason.trim(), userId: session.user.id });
	} catch (err) {
		console.error(`Could not delete the blocked file ${hash}.`, err);

		return error(500, 'The file is blocked, but could not be deleted yet. Try again.');
	}

	if (deleted?.activity) {
		await emitActivity({ id: deleted.activity.id });
	}

	return Response.json({ hash });
}
