import prisma from '$lib/prisma.server';
import { error } from '@sveltejs/kit';
import { UNCONFIRMED_UPLOAD } from '$lib/db/content/unconfirmed';
import { toSafeJSON } from '$lib/utils/json';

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
