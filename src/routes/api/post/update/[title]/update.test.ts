import { beforeEach, expect, test, vi } from 'vitest';
import { $createParagraphNode, $getRoot } from 'lexical';
import { base64ToUint8Array, uint8ArrayToBase64 } from 'uint8array-extras';

import { updatePost, updatePostTitle } from '#lib/db/post/update.js';
import { seedState } from '#lib/y/headless.js';
import { $write, config, edited, read } from '#lib/yjs/legacy.fixtures.ts';
import { withCurrentLayoutV2 } from '#lib/y/layout.js';
import { getLayout, oldTab, stored as layout3 } from '#lib/y/layout.fixtures.ts';
import { _getYPostByTitle } from '../../read/[title]/+server';
import { POST } from './+server';
import { InvalidArticleError } from '#lib/errors/InvalidArticle.js';
import { serverRunValidations } from '#lib/components/editor/validations/index.server.js';
import { checkMissingArticleLinks } from '#lib/components/editor/validations/missingArticleLinks.server.js';
import { getInternalIds } from '#lib/components/editor/utils/getInternalIds.js';
import { refreshAfterRename } from '#lib/post/refreshAfterRename.server.js';
import { invalidatePostCache } from '#lib/cloudflare.server.js';
import { readSystemYPostRelations } from '#lib/db/post/read.js';
import { createContentDescriptions } from '#lib/db/content/description.js';
import { validateUploads } from '#lib/s3/validateUploads.server.js';
import { $createImageNode } from '#lib/lexical/custom.js';

vi.mock('#lib/db/post/read.js', () => ({
	readSystemYPostRelations: vi.fn(async () => []),
	readYPostByTitle: vi.fn(async () => null),
}));
vi.mock('#lib/db/post/update.js', () => ({
	updatePost: vi.fn(async () => ({ id: 'post-update', createdTimestamp: new Date() })),
	updatePostTitle: vi.fn(),
}));
vi.mock('#lib/db/post/html.js', () => ({ upsertHTML: vi.fn() }));
vi.mock('#lib/cloudflare.server.js', () => ({ invalidatePostCache: vi.fn() }));
vi.mock('#lib/worker/toHTML/index.js', () => ({
	default: vi.fn(async () => ({ html: '', text: '' })),
}));
vi.mock('#lib/worker/initialUpdate/index.js', () => ({ default: vi.fn() }));
vi.mock('#lib/s3/validateUploads.server.js', () => ({
	validateUploads: vi.fn(async () => []),
	pruneFailedUploads: vi.fn(),
}));
vi.mock('#lib/components/editor/validations/index.server.js', () => ({
	serverRunValidations: vi.fn(),
}));
vi.mock('#lib/components/editor/validations/missingArticleLinks.server.js', () => ({
	checkMissingArticleLinks: vi.fn(async () => []),
}));
vi.mock('#lib/components/editor/utils/getInternalIds.js', async (original) => ({
	...(await original<typeof import('#lib/components/editor/utils/getInternalIds.js')>()),
	getInternalIds: vi.fn(() => []),
}));
vi.mock('../../read/[title]/+server', () => ({ _getYPostByTitle: vi.fn() }));
vi.mock('#lib/db/content/add.js', () => ({ getAddedFiles: vi.fn(async () => []) }));
vi.mock('#lib/db/activity/emit.js', () => ({ emitActivity: vi.fn() }));
vi.mock('#lib/db/content/description.js', () => ({
	createContentDescriptions: vi.fn(async () => []),
}));
vi.mock('#lib/post/refreshAfterRename.server.js', () => ({
	refreshAfterRename: vi.fn(async () => {}),
}));

const seed = seedState(config(), $write('stored before the migration'));
const current = await edited(seed, $write('written by someone else since'));

const submit = (
	update: Uint8Array,
	{
		isModerator = false,
		allowMissingArticles = undefined as string[] | undefined,
		newTitle = undefined as string | undefined,
		requireLatest = undefined as boolean | undefined,
		title = 'article',
	} = {}
) =>
	POST({
		request: new Request(`http://localhost/api/post/update/${title}`, {
			method: 'POST',
			body: JSON.stringify({
				content: uint8ArrayToBase64(update),
				allowMissingArticles,
				newTitle,
				requireLatest,
			}),
		}),
		params: { title },
		locals: {
			isBlocked: false,
			isModerator,
			auth: async () => ({ user: { id: 'user', name: 'user' } }),
		},
	} as never);

const stored = () => {
	const [{ content }] = vi.mocked(updatePost).mock.calls[0];

	return { row: base64ToUint8Array(content), article: read(current, base64ToUint8Array(content)) };
};

beforeEach(() => {
	vi.mocked(updatePost).mockClear();
	vi.mocked(refreshAfterRename).mockClear();
	vi.mocked(invalidatePostCache).mockClear();
	vi.mocked(updatePostTitle).mockClear();
	vi.mocked(validateUploads).mockResolvedValue([]);
	vi.mocked(_getYPostByTitle).mockResolvedValue({
		id: 'post',
		title: 'article',
		rawTitle: 'Article',
		outRelations: [],
		originalAuthorId: 'user',
		update: uint8ArrayToBase64(current),
	} as never);
});

test('an update from the @lexical/y editor is stored', async () => {
	const response = await submit(await edited(current, $write('typed now')));

	expect(response.status).toBe(200);
	expect(stored().article).toEqual([
		'stored before the migration',
		'written by someone else since',
		'typed now',
	]);
});

test('an editor behind the article is refused with the article as it is now', async () => {
	const response = await submit(await edited(seed, $write('typed now')), { requireLatest: true });

	expect(response.status).toBe(409);
	expect((await response.json()).update).toBe(uint8ArrayToBase64(current));
	expect(updatePost).not.toHaveBeenCalled();
});

test('an editor that holds the article as it is now is stored', async () => {
	const response = await submit(await edited(current, $write('typed now')), {
		requireLatest: true,
	});

	expect(response.status).toBe(200);
	expect(stored().article).toEqual([
		'stored before the migration',
		'written by someone else since',
		'typed now',
	]);
});

test('an editor that migrated the layout of an article still on an older one is stored', async () => {
	storedAs(layout3);

	const response = await submit(await edited(withCurrentLayoutV2(layout3), $write('typed now')), {
		requireLatest: true,
	});

	expect(response.status).toBe(200);
});

test('an editor that migrated the layout holds the same migration saved by another', async () => {
	storedAs(withCurrentLayoutV2(layout3));

	const response = await submit(await edited(withCurrentLayoutV2(layout3), $write('typed now')), {
		requireLatest: true,
	});

	expect(response.status).toBe(200);
});

test('images that are base64 or links refuse the save with the blocks holding them', async () => {
	vi.mocked(serverRunValidations).mockRejectedValueOnce(
		new InvalidArticleError('An image is inserted as a link. Upload it instead.', {
			blocks: [{ id: 'block', label: 'image' }],
		})
	);

	await expect(submit(await edited(current, $write('typed now')))).rejects.toMatchObject({
		status: 400,
		body: {
			message: 'An image is inserted as a link. Upload it instead.',
			blocks: [{ id: 'block', label: 'image' }],
		},
	});
});

test('the missing articles a writer was shown are passed on to keep their links', async () => {
	await submit(await edited(current, $write('typed now')), { allowMissingArticles: ['gone'] });

	expect(checkMissingArticleLinks).toHaveBeenCalledWith(expect.anything(), ['gone']);
});

test('links kept to articles that no longer exist are not related to them, and the update says so', async () => {
	vi.mocked(getInternalIds).mockReturnValueOnce(['forsen', 'deleted']);
	vi.mocked(checkMissingArticleLinks).mockResolvedValueOnce(['deleted']);

	const response = await submit(await edited(current, $write('typed now')), {
		allowMissingArticles: ['deleted'],
	});

	expect(response.status).toBe(200);
	const [body] = vi.mocked(updatePost).mock.calls[0];
	expect(body.outRelations).toEqual([{ isSystem: false, toPostId: 'forsen' }]);
	expect(body.missingArticles).toEqual(['deleted']);
});

test('a rename refreshes the articles around the renamed article', async () => {
	vi.mocked(updatePostTitle).mockResolvedValueOnce({
		title: 'renamed',
		rawTitle: 'Renamed',
	} as never);

	const response = await submit(await edited(current, $write('typed now')), {
		isModerator: true,
		newTitle: 'Renamed',
	});

	expect(response.status).toBe(200);
	expect(refreshAfterRename).toHaveBeenCalledWith('post');
	expect(invalidatePostCache).toHaveBeenCalledWith(['article', 'renamed']);
	expect(vi.mocked(invalidatePostCache).mock.invocationCallOrder[0]).toBeGreaterThan(
		vi.mocked(updatePostTitle).mock.invocationCallOrder[0]
	);
});

test('an update that keeps the title refreshes nothing else', async () => {
	await submit(await edited(current, $write('typed now')), { isModerator: true });

	expect(refreshAfterRename).not.toHaveBeenCalled();
});

const storedAs = (update: Uint8Array) =>
	vi.mocked(_getYPostByTitle).mockResolvedValue({
		id: 'post',
		title: 'article',
		rawTitle: 'Article',
		outRelations: [],
		originalAuthorId: 'user',
		update: uint8ArrayToBase64(update),
	} as never);

const storedRow = () => base64ToUint8Array(vi.mocked(updatePost).mock.calls[0][0].content);

test('an edit from a tab on an older layout migrates an article that is still on it', async () => {
	storedAs(layout3);

	const response = await submit(oldTab);

	expect(response.status).toBe(200);
	expect(getLayout(layout3, storedRow())).toBeNull();
	expect(read(layout3, storedRow())).toEqual(['typed in an old tab', ...read(layout3)]);
});

test('an edit from a tab on an older layout is merged into an article that was migrated', async () => {
	const migrated = withCurrentLayoutV2(layout3);
	storedAs(migrated);

	const response = await submit(oldTab);

	expect(response.status).toBe(200);
	expect(getLayout(migrated, storedRow())).toBeNull();
	expect(read(migrated, storedRow())).toEqual(['typed in an old tab', ...read(layout3)]);
});

test('an edit of an article on an older layout, migrated by the editor that opened it, is stored', async () => {
	storedAs(layout3);

	const response = await submit(await edited(withCurrentLayoutV2(layout3), $write('typed now')));

	expect(response.status).toBe(200);
	expect(getLayout(layout3, storedRow())).toBeNull();
	expect(read(layout3, storedRow())).toEqual([...read(layout3), 'typed now']);
});

const description = {
	id: 'upload',
	title: 'content:upload',
	rawTitle: 'forsen.png',
	outRelations: [],
	originalAuthorId: 'user',
	update: null,
};

const describedAs = () => {
	vi.mocked(readSystemYPostRelations).mockResolvedValueOnce([
		{ fromPostId: 'upload', toPostId: 'content', isSystem: true },
	]);
};

test("a content's first description creates it, and is stored whole as its first update", async () => {
	vi.mocked(_getYPostByTitle).mockResolvedValueOnce(description as never);
	describedAs();

	const response = await submit(seedState(config(), $write('from a stream')), {
		title: 'content:upload',
		requireLatest: true,
	});

	expect(response.status).toBe(200);
	expect(createContentDescriptions).toHaveBeenCalledWith(['upload']);
	const [body] = vi.mocked(updatePost).mock.calls[0];
	expect(body.isFirstUpdate).toBe(true);
	expect(read(storedRow())).toEqual(['from a stream']);
});

test('a description of content that does not exist is not found', async () => {
	vi.mocked(_getYPostByTitle).mockRejectedValueOnce(404);

	await expect(
		submit(seedState(config(), $write('from a stream')), { title: 'content:gone' })
	).rejects.toMatchObject({ status: 404 });
	expect(updatePost).not.toHaveBeenCalled();
});

test("a description keeps the content's title, even for moderators", async () => {
	vi.mocked(_getYPostByTitle).mockResolvedValueOnce(description as never);
	describedAs();

	const response = await submit(seedState(config(), $write('from a stream')), {
		title: 'content:upload',
		isModerator: true,
		newTitle: 'Renamed',
	});

	expect(response.status).toBe(200);
	expect(updatePostTitle).not.toHaveBeenCalled();
	expect(vi.mocked(updatePost).mock.calls[0][1].newTitle).toBeUndefined();
});

test('a post with nothing stored that is not a description is refused', async () => {
	vi.mocked(_getYPostByTitle).mockResolvedValueOnce({ ...description, title: 'article' } as never);

	await expect(submit(seedState(config(), $write('typed now')))).rejects.toMatchObject({
		status: 401,
	});
	expect(updatePost).not.toHaveBeenCalled();
});

test('an article cannot be renamed into a description', async () => {
	await expect(
		submit(await edited(current, $write('typed now')), {
			isModerator: true,
			newTitle: 'Content: upload',
		})
	).rejects.toMatchObject({ status: 400 });
});

test('an article can be saved with an image that was blocked or deleted since, but not with a new one', async () => {
	const $addImage = (src: string) => () => {
		$getRoot().append($createParagraphNode().append($createImageNode({ src })));
	};
	const withImage = await edited(current, $addImage('a'.repeat(64)));
	storedAs(withImage);
	vi.mocked(validateUploads).mockImplementation(async (images) =>
		images.map((image) => ({ ...image, message: 'This file is blocked.' }))
	);

	const response = await submit(await edited(withImage, $write('typed now')));

	expect(response.status).toBe(200);
	expect(updatePost).toHaveBeenCalledOnce();

	await expect(submit(await edited(withImage, $addImage('b'.repeat(64))))).rejects.toMatchObject({
		status: 400,
		body: { message: expect.stringContaining('This file is blocked.') },
	});
	expect(updatePost).toHaveBeenCalledOnce();
});
