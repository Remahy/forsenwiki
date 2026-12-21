import { Worker } from 'node:worker_threads';
import { SYSTEM } from '../src/lib/constants/constants.js';
import { ACTIVITY_TYPES } from '../src/lib/constants/activity.js';

/** @typedef {{ update: string, byteLength: number, totalByteLength: number } | { update: null }} Migrated */
/** @typedef {{ migrate: (rows: string[]) => Promise<Migrated>, terminate: () => Promise<void> }} Migrator */

/**
 * @param {number} heapLimitMb
 * @param {URL} [workerURL]
 * @returns {Migrator}
 */
export function createMigrator(
	heapLimitMb,
	workerURL = new URL('./migrateLexicalYLayout.worker.js', import.meta.url)
) {
	/** @type {Worker | null} */
	let worker = null;

	return {
		migrate: (rows) =>
			new Promise((resolve, reject) => {
				worker ??= new Worker(workerURL, {
					resourceLimits: { maxOldGenerationSizeMb: heapLimitMb },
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
			}),
		terminate: async () => {
			await worker?.terminate();
			worker = null;
		},
	};
}

/**
 * @param {import('../src/generated/prisma/client.ts').PrismaClient} prisma
 * @param {Migrator} migrator
 * @param {{ dryRun?: boolean, onlyTitle?: string | null, explanation?: string, savedBefore?: Date }} [options]
 */
export async function migratePosts(
	prisma,
	migrator,
	{
		dryRun = false,
		onlyTitle = null,
		explanation = 'Converted to a newer format.',
		savedBefore,
	} = {}
) {
	const posts = await prisma.yPost.findMany({
		where: {
			...(onlyTitle ? { title: onlyTitle } : {}),
			postUpdates: {
				some: { format: 'LEXICAL_Y' },
				...(savedBefore ? { none: { createdTimestamp: { gte: savedBefore } } } : {}),
			},
		},
		select: { id: true, title: true },
		orderBy: { createdTimestamp: 'asc' },
	});

	const stats = { migrated: 0, current: 0, skipped: 0, bytes: 0 };
	/** @type {string[]} */
	const failed = [];

	for (const post of posts) {
		try {
			const rows = await prisma.yPostUpdate.findMany({
				where: { postId: post.id, format: 'LEXICAL_Y' },
				select: { content: true },
				orderBy: { createdTimestamp: 'asc' },
			});

			const result = await migrator.migrate(rows.map(({ content }) => content));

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

			const isMigrated = await prisma.$transaction(async (tx) => {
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
										explanation,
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

			stats[isMigrated ? 'migrated' : 'skipped']++;
		} catch (err) {
			failed.push(post.title);
			console.error(`FAILED   ${post.title}: not migrated`, err);
		}
	}

	return { stats, failed };
}
