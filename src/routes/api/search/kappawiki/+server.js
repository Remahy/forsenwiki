import { error } from '@sveltejs/kit';
import { getBlockedFiles } from '#lib/db/blockedFile/read.js';
import { ForbiddenError } from '#lib/errors/Forbidden.js';
import { FILE_TYPES } from '#lib/s3/limits.js';
import { storage } from '#lib/s3/storage.server.js';
import { _parseSearchParamsForSearch } from '../+server';

const MAX_QUERY_LENGTH = 255;

export async function GET({ url, locals }) {
	const session = await locals.auth();

	if (!session?.user?.id) {
		return ForbiddenError();
	}

	if (!storage?.search) {
		return error(404);
	}

	const { query, options } = _parseSearchParamsForSearch(url);

	try {
		const { files, next } = await storage.search({
			query: query.slice(0, MAX_QUERY_LENGTH),
			types: FILE_TYPES.filter((type) => options.contentTypes.includes(type)),
			order: options.orderBy === 'asc' ? 'oldest' : 'newest',
			after: url.searchParams.get('after'),
		});

		const blocked = await getBlockedFiles(files.map(({ hash }) => hash));
		const allowed = files.filter(({ hash }) => !blocked.some((file) => file.hash === hash));

		return Response.json({
			results: allowed.map(({ hash, name, type, contentType, isNSFW, createdAt, wikis }) => ({
				id: hash,
				type: 'content',
				fileType: type,
				contentType,
				createdTimestamp: createdAt,
				rawTitle: name,
				title: hash,
				isNSFW,
				wikis,
			})),
			next,
		});
	} catch (err) {
		console.warn('Could not search the files of other wikis.', err);

		return error(503, "Files from other wikis can't be shown right now.");
	}
}
