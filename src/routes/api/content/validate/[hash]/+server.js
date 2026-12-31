import prisma from '#lib/prisma.server.js';
import { error } from '@sveltejs/kit';
import { UNCONFIRMED_UPLOAD } from '#lib/db/content/unconfirmed.js';
import { toSafeJSON } from '#lib/utils/json.js';

export async function GET({ params, locals }) {
	const { hash } = params;

	const res = await prisma.content.findUnique({ where: { hash, NOT: UNCONFIRMED_UPLOAD } });

	if (!res) {
		return error(404);
	}

	const { isModerator } = locals;
	if (!isModerator) {
		res.metadata = {};
	}

	return Response.json(toSafeJSON(res));
}
