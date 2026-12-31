import { error } from '@sveltejs/kit';
import { readAuthorsForYPostByTitle, readYPostByTitle } from '#lib/db/post/read.js';
import { sanitizeTitle } from '#lib/components/editor/utils/sanitizeTitle.js';

export async function GET({ params }) {
	const { sanitized: title } = sanitizeTitle(params.title);

	const post = await readYPostByTitle(title);

	if (!post) {
		return error(404);
	}

	const rawAuthors = await readAuthorsForYPostByTitle(post.title);
	const authors = rawAuthors.map(({ user }) => user);

	return Response.json(authors);
}
