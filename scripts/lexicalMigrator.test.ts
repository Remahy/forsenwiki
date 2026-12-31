// @vitest-environment node
// The script runs in Node, and its worker refuses jsdom's URL.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { base64ToUint8Array, uint8ArrayToBase64 } from 'uint8array-extras';

import { articleExtension } from '#lib/components/editor/config/article.js';
import { ACTIVITY_TYPES } from '#lib/constants/activity.js';
import { EDITOR_IS_READONLY, SYSTEM } from '#lib/constants/constants.js';
import { readState, seedState } from '#lib/y/headless.js';
import { large, getLayout, rows as layout3Rows, storedJSON } from '#lib/y/layout.fixtures.ts';
import { $getEditor } from 'lexical';
import { mergePostUpdatesV2 } from '#lib/y/utils.js';
import { $write } from '#lib/yjs/legacy.fixtures.ts';
import { createMigrator, migratePosts, type Migrator } from './lexicalMigrator.js';

type Row = {
	content: string;
	format: string;
	userId?: string;
	activity?: unknown;
	createdTimestamp?: Date;
};
type Post = { id: string; title: string; rows: Row[]; totalByteLength?: number };

const config = () => articleExtension(null, EDITOR_IS_READONLY, null);

const lexicalY = (update: Uint8Array): Row => ({
	content: uint8ArrayToBase64(update),
	format: 'LEXICAL_Y',
});

const current = seedState(config(), $write('written on the current layout'));

const posts = (): Post[] => [
	{ id: 'old', title: 'old', rows: layout3Rows.map(lexicalY) },
	{ id: 'current', title: 'current', rows: [lexicalY(current)] },
	{ id: 'legacy', title: 'legacy', rows: [{ content: 'AAA=', format: 'YJS13' }] },
];

// What the script reads and writes, on rows kept in memory.
const fakePrisma = (db: Post[], { onRead = (_post: Post) => {} } = {}) => {
	const post = (id: string) => db.find((p) => p.id === id)!;
	const lexicalYRows = (id: string) => post(id).rows.filter((row) => row.format === 'LEXICAL_Y');

	const prisma = {
		yPost: {
			findMany: async ({
				where,
			}: {
				where: { title?: string; postUpdates: { none?: { createdTimestamp: { gte: Date } } } };
			}) =>
				db
					.filter(
						(p) =>
							(!where.title || p.title === where.title) &&
							!p.rows.some(
								(row) =>
									where.postUpdates.none &&
									row.createdTimestamp &&
									row.createdTimestamp >= where.postUpdates.none.createdTimestamp.gte
							) &&
							lexicalYRows(p.id).length
					)
					.map(({ id, title }) => ({ id, title })),
			update: async ({
				where,
				data,
			}: {
				where: { id: string };
				data: { totalByteLength: number };
			}) => {
				post(where.id).totalByteLength = data.totalByteLength;
			},
		},
		yPostUpdate: {
			findMany: async ({ where }: { where: { postId: string } }) => {
				const rows = lexicalYRows(where.postId).map(({ content }) => ({ content }));
				onRead(post(where.postId));
				return rows;
			},
			count: async ({ where }: { where: { postId: string } }) => lexicalYRows(where.postId).length,
		},
		yPostUpdateMetadata: {
			create: async ({ data }: { data: any }) => {
				const { content, format, post: to, activities } = data.postUpdate.create;
				post(to.connect.id).rows.push({
					content,
					format,
					userId: data.user.connect.id,
					activity: activities.create,
					createdTimestamp: new Date(),
				});
			},
		},
		$transaction: (run: (tx: unknown) => unknown) => run(prisma),
	};

	return prisma as never;
};

const merged = (post: Post) =>
	mergePostUpdatesV2(
		post.rows
			.filter((row) => row.format === 'LEXICAL_Y')
			.map((row) => base64ToUint8Array(row.content)) as never
	);

const layoutOfPost = (post: Post) => getLayout(merged(post));

const $state = () => $getEditor().getEditorState().toJSON();

let migrator: Migrator;

beforeEach(() => {
	migrator = createMigrator(2048);
	vi.spyOn(console, 'log').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(async () => {
	await migrator.terminate();
	vi.restoreAllMocks();
});

test('a post on an older layout gets a system row that migrates it, and reads the same', async () => {
	const db = posts();
	const [old] = db;

	expect(layoutOfPost(old)).toBe(3);

	const { stats, failed } = await migratePosts(fakePrisma(db), migrator);

	expect(failed).toEqual([]);
	expect(stats).toMatchObject({ migrated: 1, current: 1, skipped: 0 });
	expect(old.rows).toHaveLength(layout3Rows.length + 1);
	expect(old.rows.at(-1)).toMatchObject({
		format: 'LEXICAL_Y',
		userId: SYSTEM,
		activity: { type: ACTIVITY_TYPES.ARTICLE_UPDATE, explanation: 'Converted to a newer format.' },
	});
	expect(layoutOfPost(old)).toBeNull();
	expect(old.totalByteLength).toBe(merged(old).byteLength);
	expect(readState(config(), merged(old), $state)).toEqual(storedJSON);
});

test('a post on the current layout and a post that is not converted are left alone', async () => {
	const db = posts();
	const before = structuredClone(db);

	await migratePosts(fakePrisma(db), migrator);

	expect(db.slice(1)).toEqual(before.slice(1));
});

test('a second run changes nothing', async () => {
	const db = posts();

	await migratePosts(fakePrisma(db), migrator);
	const after = structuredClone(db);
	const { stats } = await migratePosts(fakePrisma(db), migrator);

	expect(stats).toMatchObject({ migrated: 0, current: 2 });
	expect(db).toEqual(after);
});

test('a migration with a cutoff skips posts saved since, its own rows included', async () => {
	const savedBefore = new Date();
	const db = [
		...posts(),
		{
			id: 'saved',
			title: 'saved',
			rows: [{ ...lexicalY(current), createdTimestamp: new Date(savedBefore.getTime() + 1) }],
		},
	];

	const read: string[] = [];
	const onRead = (post: Post) => read.push(post.id);

	await migratePosts(fakePrisma(db, { onRead }), migrator, { savedBefore });
	expect(read).toEqual(['old', 'current']);

	read.length = 0;
	await migratePosts(fakePrisma(db, { onRead }), migrator, { savedBefore });
	expect(read).toEqual(['current']);
});

test('a dry run counts the migration and writes nothing', async () => {
	const db = posts();
	const before = structuredClone(db);

	const { stats } = await migratePosts(fakePrisma(db), migrator, { dryRun: true });

	expect(stats).toMatchObject({ migrated: 1, current: 1 });
	expect(stats.bytes).toBeGreaterThan(0);
	expect(db).toEqual(before);
});

test('a title migrates only that post', async () => {
	const db = [...posts(), { id: 'old2', title: 'old2', rows: layout3Rows.map(lexicalY) }];

	const { stats } = await migratePosts(fakePrisma(db), migrator, { onlyTitle: 'old2' });

	expect(stats).toMatchObject({ migrated: 1, current: 0 });
	expect(layoutOfPost(db[0])).toBe(3);
	expect(layoutOfPost(db[3])).toBeNull();
});

test('a post saved while it was migrated is left for the next launch', async () => {
	const db = posts();
	const [old] = db;
	const saved = lexicalY(current);

	const { stats } = await migratePosts(
		fakePrisma(db, {
			onRead: (post) => {
				if (post === old) {
					post.rows.push(saved);
				}
			},
		}),
		migrator
	);

	expect(stats).toMatchObject({ migrated: 0, skipped: 1 });
	expect(old.rows.at(-1)).toBe(saved);
	expect(old.totalByteLength).toBeUndefined();
});

test('a post over the heap limit fails alone, and the next post is migrated by a new worker', async () => {
	await migrator.terminate();
	// The small post needs < 16 MB, the large one > 96 MB.
	migrator = createMigrator(32);

	const db = [{ id: 'large', title: 'large', rows: [lexicalY(large())] }, ...posts()];

	const { stats, failed } = await migratePosts(fakePrisma(db), migrator);

	expect(failed).toEqual(['large']);
	expect(console.error).toHaveBeenCalledWith(
		'FAILED   large: not migrated',
		expect.objectContaining({ code: 'ERR_WORKER_OUT_OF_MEMORY' })
	);
	expect(db[0].rows).toHaveLength(1);
	expect(stats).toMatchObject({ migrated: 1, current: 1 });
	expect(layoutOfPost(db[1])).toBeNull();
});
