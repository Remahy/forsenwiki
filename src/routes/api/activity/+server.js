import { readActivities } from '#lib/db/activity/read.js';
import { getActivityFilters } from '#lib/utils/activity.js';
import { toSafeJSON } from '#lib/utils/json.js';

export async function GET({ url, locals }) {
	const { isModerator } = locals;

	const filters = getActivityFilters(url.searchParams);

	const res = await readActivities(filters, { isModerator });

	return Response.json(toSafeJSON(res));
}
