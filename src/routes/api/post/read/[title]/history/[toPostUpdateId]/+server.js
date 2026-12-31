import { error } from '@sveltejs/kit';
import { readYPostUpdatesWithIdByTitle } from '#lib/db/post/read.js';
import { yPostUpdatesV2ToBase64 } from '#lib/y/utils.js';
import { canDiff, getHistoryRows } from '#lib/y/rows.js';
import { readAuthorForYPostUpdate } from '#lib/db/metadata/read.js';
import { toSafeJSON } from '#lib/utils/json.js';
import { updateToHTML } from '#lib/lexical/updateToHTML.js';
import { sanitizeTitle } from '#lib/components/editor/utils/sanitizeTitle.js';
import { PX_WIDTHS_SINCE } from '#lib/constants/table.js';

/**
 * @param {string} title
 * @param {string} toPostUpdateId
 */
export async function _getToYPostUpdateIdByTitle(title, toPostUpdateId) {
	const res = await readYPostUpdatesWithIdByTitle(title);

	if (!res) {
		throw 404;
	}

	const toPostUpdateIdIndex = res.postUpdates.findIndex(({ id }) => id === toPostUpdateId);

	if (toPostUpdateIdIndex === -1) {
		throw 404;
	}

	let current = false;
	if (toPostUpdateIdIndex === res.postUpdates.length - 1) {
		current = true;
	}

	const {
		id,
		createdTimestamp,
		metadata: { byteLength, newTitle, oldTitle },
	} = res.postUpdates[toPostUpdateIdIndex];

	const { format, rows: toPostUpdates } = getHistoryRows(res.postUpdates, toPostUpdateIdIndex);
	const base64String = yPostUpdatesV2ToBase64(toPostUpdates);

	const recentPostUpdateId = res.postUpdates[res.postUpdates.length - 1].id;

	const [author, html] = await Promise.allSettled([
		readAuthorForYPostUpdate(id),
		base64String
			? updateToHTML(base64String, format, undefined, createdTimestamp < PX_WIDTHS_SINCE)
			: null,
	]);

	return {
		createdTimestamp,
		author: author.status === 'fulfilled' ? author.value : null,
		html: html.status === 'fulfilled' ? html.value : null,
		current,
		comparable: canDiff(res.postUpdates[toPostUpdateIdIndex], res.postUpdates.at(-1)),
		byteLength,
		newTitle,
		oldTitle,
		toPostUpdateId: id,
		recentPostUpdateId,
		outRelations: res.outRelations,
		title: res.title,
		rawTitle: res.rawTitle,
	};
}

export async function GET({ params }) {
	const { title: rawTitle, toPostUpdateId } = params;
	const { sanitized: title } = sanitizeTitle(rawTitle);

	try {
		const res = await _getToYPostUpdateIdByTitle(title, toPostUpdateId);

		return Response.json(toSafeJSON(res));
	} catch (err) {
		if (typeof err === 'number') {
			return error(err);
		}

		throw err;
	}
}
