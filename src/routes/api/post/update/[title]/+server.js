import { error, isHttpError } from '@sveltejs/kit';
import { $getEditor as getEditor } from 'lexical';
import { base64ToUint8Array, uint8ArrayToBase64 } from 'uint8array-extras';

import {
	containsUpdate,
	convertUpdateFormatV2ToV1,
	diffUpdateUsingStateVectorV2,
	getStateVectorFromUpdateV2,
	mergePostUpdatesV2,
	postUpdatesToUint8Arr,
} from '#lib/y/utils.js';
import { ForbiddenError } from '#lib/errors/Forbidden.js';
import { getYAndEditor, readState } from '#lib/y/headless.js';
import { withCurrentLayoutV2 } from '#lib/y/layout.js';
import { InvalidPost } from '#lib/errors/InvalidPost.js';
import { getInternalIds } from '#lib/components/editor/utils/getInternalIds.js';
import { readSystemYPostRelations, readYPostByTitle } from '#lib/db/post/read.js';
import { updatePostTitle, updatePost } from '#lib/db/post/update.js';
import { invalidatePostCache } from '#lib/cloudflare.server.js';
import { refreshAfterRename } from '#lib/post/refreshAfterRename.server.js';
import { upsertHTML } from '#lib/db/post/html.js';
import { getAddedFiles } from '#lib/db/content/add.js';
import { emitActivity } from '#lib/db/activity/emit.js';
import { articleExtension } from '#lib/components/editor/config/article.js';
import toHTML from '#lib/worker/toHTML/index.js';
import {
	AVAILABLE_DISCLAIMER_TAGS,
	EDITOR_IS_READONLY,
	Y_POST_TYPES,
} from '#lib/constants/constants.js';
import { sanitizeTitle } from '#lib/components/editor/utils/sanitizeTitle.js';
import { isSystem } from '#lib/utils/isSystem.js';
import { getUniqueImageHashes } from '#lib/components/editor/utils/getImages.js';
import { getContentReferences } from '#lib/components/editor/utils/getContentReferences.js';
import { validateUploads, pruneFailedUploads } from '#lib/s3/validateUploads.server.js';
import { serverRunValidations } from '#lib/components/editor/validations/index.server.js';
import { _getYPostByTitle } from '../../read/[title]/+server';
import { FailedUploadsError } from '#lib/errors/FailedUploads.js';
import { getImageBlockIds } from '#lib/components/editor/utils/getImageBlockIds.js';
import { InvalidArticleError, InvalidArticleResponse } from '#lib/errors/InvalidArticle.js';
import { checkMissingArticleLinks } from '#lib/components/editor/validations/missingArticleLinks.server.js';
import { createContentDescriptions } from '#lib/db/content/description.js';
import { getContentIdFromTitle } from '#lib/utils/contentTitle.js';

/**
 * @typedef {Array<{ code: string, field: string, value?: string }>} PartialErrors
 */

/**
 * @param {Awaited<ReturnType<_getYPostByTitle>>} post
 * @param {string} newTitle
 * @param {PartialErrors} partialErrors
 */
const validateTitle = async (post, newTitle, partialErrors) => {
	const isNewTitle = newTitle !== post.rawTitle;

	if (!isNewTitle) {
		return undefined;
	}

	if (newTitle.toLowerCase().startsWith('user:')) {
		return error(400, '"User:" prefix can only be used for user bio.');
	}

	if (getContentIdFromTitle(newTitle)) {
		return error(400, '"Content:" prefix can only be used for content descriptions.');
	}

	const sanitizedTitle = sanitizeTitle(newTitle);
	if (!sanitizedTitle.sanitized) {
		partialErrors.push({
			code: newTitle.length ? 'ILLEGAL' : 'EMPTY',
			field: 'newTitle',
			value: newTitle,
		});
		return undefined;
	}

	const foundTitle = await readYPostByTitle(sanitizedTitle.sanitized);
	if (foundTitle) {
		partialErrors.push({ code: 'EXISTS', field: 'newTitle', value: newTitle });
		return undefined;
	}

	return sanitizedTitle;
};

/**
 * @typedef {Object} UpdateBody
 * @property {string} content
 * @property {string | null} [newTitle] Skip if user is not moderator.
 * @property {string[]} [disclaimerTags]
 * @property {string[]} [allowMissingArticles]
 * @property {boolean} [requireLatest]
 */

export async function POST({ request, locals, params }) {
	const { isBlocked, isModerator, auth } = locals;

	if (isBlocked) {
		return ForbiddenError();
	}

	/**
	 * @type {PartialErrors}
	 */
	const partialErrors = [];

	const session = await auth();
	if (!session?.user?.id || !session?.user?.name) {
		return ForbiddenError();
	}

	/** @type {UpdateBody} */
	const {
		content,
		disclaimerTags: disclaimerRawTags,
		allowMissingArticles,
		requireLatest,
		...rest
	} = await request.json();

	let { newTitle } = rest;

	const { sanitized: title } = sanitizeTitle(params.title);
	const contentId = getContentIdFromTitle(title);

	if (contentId) {
		await createContentDescriptions([contentId]);
	}

	let post;
	try {
		post = await _getYPostByTitle(title);
	} catch (err) {
		if (typeof err === 'number') {
			return error(err);
		}

		throw err;
	}

	const current = post.update;

	const systemRelations = await readSystemYPostRelations(post.id);

	const isDescription = systemRelations.some(({ toPostId }) => toPostId === Y_POST_TYPES.CONTENT);

	// A content's description starts empty.
	if (isSystem(post) || (!current && !isDescription)) {
		return ForbiddenError('This is a system post that cannot be edited.');
	}

	if (isDescription) {
		newTitle = null;
	}

	if (systemRelations.some(({ toPostId }) => toPostId === Y_POST_TYPES.BIO)) {
		newTitle = null;

		if (post.originalAuthorId !== session.user.id) {
			return ForbiddenError("You're not allowed to edit someone else's bio.");
		}
	}

	// Current
	const currentUpdate = current ? base64ToUint8Array(current) : mergePostUpdatesV2([]);
	const stateVector = getStateVectorFromUpdateV2(currentUpdate);

	// Incoming update
	const [incomingUpdate] = postUpdatesToUint8Arr([{ content }]);

	if (
		requireLatest &&
		!containsUpdate(
			convertUpdateFormatV2ToV1(incomingUpdate),
			convertUpdateFormatV2ToV1(currentUpdate)
		)
	) {
		return Response.json(
			{
				message: 'Others saved this article while you were editing. Submit again.',
				update: current,
			},
			{ status: 409 }
		);
	}

	// Diff the updates
	const initialDiff = diffUpdateUsingStateVectorV2(incomingUpdate, stateVector);

	// We use this update to validate if the contents are valid.
	const combinedInitialUpdate = mergePostUpdatesV2([currentUpdate, initialDiff]);

	/** @type {ReturnType<typeof getYAndEditor>} */
	let article;
	/** @type {string[]} */
	let newImageHashes;
	/** @type {string[]} */
	let missingArticles;
	try {
		article = getYAndEditor(
			articleExtension(null, EDITOR_IS_READONLY, null),
			withCurrentLayoutV2(combinedInitialUpdate)
		);
		const editor = article.editor;

		await serverRunValidations(editor);
		missingArticles = await checkMissingArticleLinks(editor, allowMissingArticles);

		const oldImageHashes = current
			? readState(articleExtension(null, EDITOR_IS_READONLY, null), currentUpdate, () =>
					getUniqueImageHashes(getEditor())
				)
			: [];
		const currentImageHashes = getUniqueImageHashes(editor).map((hash, index) => ({ index, hash }));
		const newHashes = currentImageHashes.filter(({ hash }) => !oldImageHashes.includes(hash));
		newImageHashes = newHashes.map(({ hash }) => hash);
		const failedUploads = await validateUploads(newHashes);

		// Remove failed uploads from database.
		await pruneFailedUploads(
			failedUploads.map(({ hash }) => hash),
			session.user.id
		);

		if (failedUploads.length) {
			const failed = failedUploads.map(({ hash }) => hash);

			// This throws, gets catched by isHttpError.
			FailedUploadsError(failedUploads, getImageBlockIds(editor, failed));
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

	// By this point, we have probably modified the editor. Let's recreate a diff.
	const backendUpdate = await article.encodeV2();

	// Diff the updates
	// This is also what we save as a postUpdate
	const finalDiff = diffUpdateUsingStateVectorV2(backendUpdate, stateVector);

	const combinedFinalDiff = mergePostUpdatesV2([initialDiff, finalDiff]);

	const { byteLength } = combinedFinalDiff;

	// Total size of the YDoc with the new update.
	const { byteLength: totalByteLength } = mergePostUpdatesV2([currentUpdate, combinedFinalDiff]);

	const internalIds = getInternalIds(editor).filter((id) => !missingArticles.includes(id));
	const contentReferences = getContentReferences(editor);
	const outRelations = internalIds.map((mentionPostId) => ({
		isSystem: false,
		toPostId: mentionPostId,
	}));

	const contentBase64 = uint8ArrayToBase64(combinedFinalDiff);

	/** @type {{ raw: string, sanitized: string } | undefined} */
	let potentialNewTitle =
		isModerator && newTitle ? await validateTitle(post, newTitle, partialErrors) : undefined;

	// Only moderators can change disclaimer tags. Note: `undefined` leaves the current tags untouched.
	const disclaimerTags =
		isModerator && Array.isArray(disclaimerRawTags)
			? [...new Set(disclaimerRawTags.filter((tag) => AVAILABLE_DISCLAIMER_TAGS.includes(tag)))]
			: undefined;

	/** @type {import('#lib/db/post/update.js').UpdatePostData} */
	const body = {
		post,
		outRelations,
		disclaimerTags,
		content: contentBase64,
		newImageHashes,
		contentHashes: contentReferences.hashes,
		addedFiles: await getAddedFiles(contentReferences.hashes, session.user.id),
		externalLinks: contentReferences.links,
		missingArticles,
		isFirstUpdate: !current,
	};
	/** @type {import('#lib/db/post/update.js').UpdatePostMetadata} */
	const metadata = {
		user: { id: session.user.id },
		byteLength,
		totalByteLength,
		isModerator,
		newTitle: potentialNewTitle?.raw,
		oldTitle: post.rawTitle,
	};

	const updatedPost = await updatePost(body, metadata);

	const { html, text, image } = await toHTML({
		config: 'article',
		content: JSON.stringify(editor.getEditorState().toJSON()),
	});

	article.dispose();

	await upsertHTML(post.id, { content: html, text, image });

	let _post = { title: post.title, rawTitle: post.rawTitle };

	if (potentialNewTitle) {
		_post = await updatePostTitle({ post, newTitle: potentialNewTitle });
	}

	await invalidatePostCache([post.title, _post.title]);

	if (potentialNewTitle) {
		refreshAfterRename(post.id).catch(console.warn);
	}

	await emitActivity({ postUpdateId: updatedPost.id });

	return Response.json({
		...updatedPost,
		title: _post.title,
		partialErrors: partialErrors.length ? partialErrors : undefined,
	});
}
