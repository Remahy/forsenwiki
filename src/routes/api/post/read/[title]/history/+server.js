import { error } from '@sveltejs/kit';
import { readYPostUpdatesIdsByTitle } from '#lib/db/post/read.js';
import { toSafeJSON } from '#lib/utils/json.js';
import { sanitizeTitle } from '#lib/components/editor/utils/sanitizeTitle.js';

export async function GET({ params }) {
	const { sanitized: title } = sanitizeTitle(params.title);

	const res = await readYPostUpdatesIdsByTitle(title);

	if (!res) {
		return error(404);
	}

	return Response.json(toSafeJSON(res));
}
