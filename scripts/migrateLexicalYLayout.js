// Runs on launch (start.sh). Moves converted posts to the layout @lexical/y writes: a release may stop writing an older
// one, and the editor opens such posts read only. The migration is appended as a system row, so history keeps the
// older rows as they are.
//
// Each migration runs in a worker with a heap limit, as its cost grows faster than the post. A post over the limit is
// logged and left as it is, and the server still starts.
//
// --dry-run       Migrate and count, write nothing.
// --title <title> Only this post.

import dotenv from 'dotenv';
import dotenvExpand from 'dotenv-expand';
import { Worker } from 'node:worker_threads';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.ts';
import { SYSTEM } from '../src/lib/constants/constants.js';
import { CONVERTED_EXPLANATION, ACTIVITY_TYPES } from '../src/lib/constants/activity.js';

dotenvExpand.expand(dotenv.config());

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const onlyTitle = args.includes('--title') ? args[args.indexOf('--title') + 1] : null;

const HEAP_LIMIT_MB = Number(process.env.LAYOUT_MIGRATION_HEAP_MB) || 2048;

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

/** @typedef {{ update: string, byteLength: number, totalByteLength: number } | { update: null }} Migrated */

/** @type {Worker | null} */
let worker = null;

/**
 * @param {string[]} rows Base64 V2 updates.
 * @returns {Promise<Migrated>}
 */
const migrate = (rows) =>
	new Promise((resolve, reject) => {
		worker ??= new Worker(new URL('./migrateLexicalYLayout.worker.js', import.meta.url), {
			resourceLimits: { maxOldGenerationSizeMb: HEAP_LIMIT_MB },
		});

		const current = worker;

		/** @param {Migrated} result */
		const onMessage = (result) => {
			current.off('error', onError);
			resolve(result);
		};

		/** @param {Error} err */
		const onError = (err) => {
			current.off('message', onMessage);
			worker = null;
			reject(err);
		};

		current.once('message', onMessage);
		current.once('error', onError);
		current.postMessage({ rows });
	});

async function main() {
	const posts = await prisma.yPost.findMany({
		where: {
			...(onlyTitle ? { title: onlyTitle } : {}),
			postUpdates: { some: { format: 'LEXICAL_Y' } },
		},
		select: { id: true, title: true },
		orderBy: { createdTimestamp: 'asc' },
	});

	const stats = { migrated: 0, current: 0, skipped: 0, bytes: 0 };
	/** @type {string[]} */
	const failed = [];
	const started = Date.now();

	for (const post of posts) {
		try {
			const rows = await prisma.yPostUpdate.findMany({
				where: { postId: post.id, format: 'LEXICAL_Y' },
				select: { content: true },
				orderBy: { createdTimestamp: 'asc' },
			});

			const result = await migrate(rows.map(({ content }) => content));

			if (!result.update) {
				stats.current++;
				continue;
			}

			console.log(`ok       ${post.title}: +${result.byteLength} bytes`);
			stats.bytes += result.byteLength;

			if (dryRun) {
				stats.migrated++;
				continue;
			}

			const { update, byteLength, totalByteLength } = result;

			const written = await prisma.$transaction(async (tx) => {
				// Saved since it was read: migrated with that save, or on the next launch.
				const count = await tx.yPostUpdate.count({
					where: { postId: post.id, format: 'LEXICAL_Y' },
				});

				if (count !== rows.length) {
					return false;
				}

				await tx.yPostUpdateMetadata.create({
					data: {
						user: { connect: { id: SYSTEM } },
						byteLength,
						postUpdate: {
							create: {
								content: update,
								format: 'LEXICAL_Y',
								post: { connect: { id: post.id } },
								activities: {
									create: {
										type: ACTIVITY_TYPES.ARTICLE_UPDATE,
										explanation: CONVERTED_EXPLANATION,
										user: { connect: { id: SYSTEM } },
										post: { connect: { id: post.id } },
									},
								},
							},
						},
					},
				});

				await tx.yPost.update({ where: { id: post.id }, data: { totalByteLength } });

				return true;
			});

			stats[written ? 'migrated' : 'skipped']++;
		} catch (err) {
			failed.push(post.title);
			console.error(`FAILED   ${post.title}: not migrated`, err);
		}
	}

	await worker?.terminate();

	console.log(dryRun ? 'dry run' : 'done', { ...stats, ms: Date.now() - started });

	if (failed.length) {
		console.error('NOT MIGRATED (opens read only)', failed);
	}

	return failed.length;
}

try {
	const failedCount = await main();
	await prisma.$disconnect();
	process.exit(dryRun && failedCount ? 1 : 0);
} catch (err) {
	console.error(err);
	await prisma.$disconnect();
	process.exit(1);
}
