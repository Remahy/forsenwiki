import { error, redirect } from '@sveltejs/kit';
import { readAuthorsForYPostByTitle, readRelationsToYPostTitle } from '$lib/db/post/read';
import { sanitizeTitle } from '$lib/components/editor/utils/sanitizeTitle';
import { _getYPostHTML } from '../../api/post/read/[title]/+server';
import { getShouldCacheBustFromURL } from '$lib/utils/cacheBust';
import { toSnippet } from '$lib/utils/snippet';
import { getContentIdFromTitle, getPostPath } from '$lib/utils/contentTitle';

export async function load({ params, url, setHeaders }) {
	const { sanitized: title } = sanitizeTitle(params.title);

	if (getContentIdFromTitle(title)) {
		return redirect(307, getPostPath(title));
	}

	const shouldCacheBust = getShouldCacheBustFromURL(title, url);

	try {
		const res = await _getYPostHTML(title, shouldCacheBust);

		const rawAuthors = await readAuthorsForYPostByTitle(res.post.title);
		const authors = rawAuthors.map(({ user }) => user);

		const relatedPosts = await readRelationsToYPostTitle(res.post.title);

		setHeaders({
			Title: encodeURIComponent(res.post.rawTitle),
		});

		if (res) {
			if (res.text) {
				res.text = toSnippet(res.text);
			}

			return { ...res, authors, relatedPosts };
		}

		return error(404, 'Not found');
	} catch (err) {
		if (typeof err === 'number') {
			return error(err);
		}

		throw err;
	}
}
