import { error } from '@sveltejs/kit';
import { readYPostUpdatesIdsByTitle } from '$lib/db/post/read';
import { toSafeJSON } from '$lib/utils/json';
import { sanitizeTitle } from '$lib/components/editor/utils/sanitizeTitle';

export async function GET({ params }) {
	const { sanitized: title } = sanitizeTitle(params.title);

	const res = await readYPostUpdatesIdsByTitle(title);

	if (!res) {
		return error(404);
	}

	return Response.json(toSafeJSON(res));
}
