import { error, isHttpError } from '@sveltejs/kit';
import { base64ToUint8Array, uint8ArrayToBase64 } from 'uint8array-extras';

import { ForbiddenError } from '#lib/errors/Forbidden.js';
import { getYAndEditor } from '#lib/y/headless.js';
import { withCurrentLayoutV2 } from '#lib/y/layout.js';
import { InvalidPost } from '#lib/errors/InvalidPost.js';
import { getInternalIds } from '#lib/components/editor/utils/getInternalIds.js';
import { sanitizeTitle } from '#lib/components/editor/utils/sanitizeTitle.js';
import { createPost } from '#lib/db/post/create.js';
import { readYPostByTitle } from '#lib/db/post/read.js';
import { upsertHTML } from '#lib/db/post/html.js';
import { getAddedFiles } from '#lib/db/content/add.js';
import { emitActivity } from '#lib/db/activity/emit.js';
import { articleExtension } from '#lib/components/editor/config/article.js';
import toHTML from '#lib/worker/toHTML/index.js';
import {
	AVAILABLE_DISCLAIMER_TAGS,
	// AVAILABLE_Y_POST_TYPES,
	EDITOR_IS_READONLY,
	Y_POST_TYPES,
} from '#lib/constants/constants.js';
import { getUniqueImageHashes } from '#lib/components/editor/utils/getImages.js';
import { getContentReferences } from '#lib/components/editor/utils/getContentReferences.js';
import { pruneFailedUploads, validateUploads } from '#lib/s3/validateUploads.server.js';
import { serverRunValidations } from '#lib/components/editor/validations/index.server.js';
import { FailedUploadsError } from '#lib/errors/FailedUploads.js';
import { getImageBlockIds } from '#lib/components/editor/utils/getImageBlockIds.js';
import { InvalidArticleError, InvalidArticleResponse } from '#lib/errors/InvalidArticle.js';
import { checkMissingArticleLinks } from '#lib/components/editor/validations/missingArticleLinks.server.js';
import { getContentIdFromTitle } from '#lib/utils/contentTitle.js';

/**
 * @typedef {Object} CreateBody
 * @property {string} content
 * @property {string} title
 * @property {import('#lib/constants/constants.js').Y_POST_TYPES_VALUES} type
 * @property {string[]} [disclaimerTags]
 * @property {string[]} [allowMissingArticles]
 */

export async function POST({ request, locals }) {
	const { isBlocked, isModerator, auth } = locals;

	if (isBlocked) {
		return ForbiddenError();
	}

	const session = await auth();
	if (!session?.user?.id || !session?.user?.name) {
		return ForbiddenError();
	}

	/** @type {CreateBody} */
	const {
		title: rawTitle,
		content,
		// type: rawType,
		disclaimerTags: disclaimerRawTags,
		allowMissingArticles,
	} = await request.json();

	const disclaimerTags = Array.isArray(disclaimerRawTags)
		? [...new Set(disclaimerRawTags.filter((tag) => AVAILABLE_DISCLAIMER_TAGS.includes(tag)))]
		: [];

	// TODO: Support bio.
	// let type = AVAILABLE_Y_POST_TYPES.includes(rawType) ? rawType : Y_POST_TYPES.ARTICLE;
	const type = Y_POST_TYPES.ARTICLE;
	// @ts-ignore
	const isBio = type === Y_POST_TYPES.BIO;

	/** @type {ReturnType<typeof getYAndEditor>} */
	let article;
	let title;
	/** @type {string[]} */
	let imageHashes;
	/** @type {string[]} */
	let missingArticles = [];
	try {
		title = isBio
			? {
					raw: `User:${session.user.name}`,
					sanitized: `User:${sanitizeTitle(session.user.name).sanitized}`,
				}
			: sanitizeTitle(rawTitle);

		if (!title.sanitized) {
			// This throws, gets catched by isHttpError.
			return error(400, 'No title provided');
		}

		if (!isBio && title.raw.startsWith('User:')) {
			return error(400, 'This "User:" prefix can only be used for user bio.');
		}

		if (getContentIdFromTitle(title.raw)) {
			return error(400, 'This "Content:" prefix can only be used for content descriptions.');
		}

		const foundTitle = await readYPostByTitle(title.sanitized);
		if (foundTitle) {
			// This throws, gets catched by isHttpError.
			return error(400, 'Post with that title already exists.');
		}

		const update = base64ToUint8Array(content);

		article = getYAndEditor(
			articleExtension(null, EDITOR_IS_READONLY, null),
			withCurrentLayoutV2(update)
		);

		await serverRunValidations(article.editor);
		missingArticles = await checkMissingArticleLinks(article.editor, allowMissingArticles);

		imageHashes = getUniqueImageHashes(article.editor);
		const failedUploads = await validateUploads(
			imageHashes.map((hash, index) => ({ index, hash }))
		);
		// Remove failed uploads from database.
		await pruneFailedUploads(
			failedUploads.map(({ hash }) => hash),
			session.user.id
		);

		if (failedUploads.length) {
			const failed = failedUploads.map(({ hash }) => hash);

			// This throws, gets catched by isHttpError.
			FailedUploadsError(failedUploads, getImageBlockIds(article.editor, failed));
		}
	} catch (err) {
		if (typeof err === 'string') {
			return InvalidPost(err);
		}

		if (err instanceof InvalidArticleError) {
			return InvalidArticleResponse(err);
		}

		if (isHttpError(err)) {
			throw err;
		}

		console.error(err);
		return error(400);
	}

	const { editor } = article;

	// By this point, we have probably modified the editor. Let's recreate the content.
	const backendUpdate = await article.encodeV2();

	const { byteLength } = backendUpdate;

	const backendContent = uint8ArrayToBase64(backendUpdate);

	const internalIds = getInternalIds(editor).filter((id) => !missingArticles.includes(id));
	const contentReferences = getContentReferences(editor);

	/** @type {import('#lib/db/post/create.js').CreatePostData} */
	const body = {
		title,
		data: { content: backendContent },
		ids: internalIds,
		disclaimerTags,
		imageHashes,
		contentHashes: contentReferences.hashes,
		addedFiles: await getAddedFiles(contentReferences.hashes, session.user.id),
		externalLinks: contentReferences.links,
		missingArticles,
	};

	/** @type {import('#lib/db/post/create.js').CreatePostMetadata} */
	const metadata = {
		user: { name: session.user.name, id: session.user.id },
		byteLength,
		isModerator,
		type,
	};

	const createdPost = await createPost(body, metadata);

	article.dispose();

	const { html, text, image } = await toHTML({ config: 'article', update: backendContent });

	await upsertHTML(createdPost.id, { content: html, text, image });

	await emitActivity({ postUpdateId: createdPost.postUpdate.id });

	return Response.json({
		...createdPost,
	});
}
