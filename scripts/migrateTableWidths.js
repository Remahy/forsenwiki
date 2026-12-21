// Runs on launch (start.sh). Converts the old percentage table widths to px in posts nobody has saved since the switch,
// then renders their HTML again like a cache bust does.
//
// --dry-run       Write nothing.
// --title <title> Only this post.

import dotenv from 'dotenv';
import dotenvExpand from 'dotenv-expand';
import { fileURLToPath } from 'node:url';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.ts';
import { createKeepAliveWorker } from '../src/lib/worker/keepAliveWorker.js';
import { migratePosts } from './lexicalMigrator.js';

dotenvExpand.expand(dotenv.config());

// Set to when px widths went live. Our own rows come after it, so a converted post isn't picked up again.
const PX_WIDTHS_SINCE = new Date('2026-12-21T14:19:00Z');

const EXPLANATION = 'Converted table column widths from percentages to pixels.';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const onlyTitle = args.includes('--title') ? args[args.indexOf('--title') + 1] : null;

const HEAP_LIMIT_MB = Number(process.env.LAYOUT_MIGRATION_HEAP_MB) || 2048;

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

/** @type {(data: { job: 'migrate', rows: string[] } | { job: 'render', rows: string[], titles?: Record<string, string> }) => Promise<any>} */
const run = createKeepAliveWorker(
	fileURLToPath(new URL('../src/lib/worker/migrateTableWidths/worker.js', import.meta.url)),
	{
		name: 'migrateTableWidths',
		jobTimeout: 10 * 60_000,
		resourceLimits: { maxOldGenerationSizeMb: HEAP_LIMIT_MB },
	}
);

/**
 * @param {Date} since
 */
const renderMigratedPosts = async (since) => {
	const posts = await prisma.yPost.findMany({
		where: { activities: { some: { explanation: EXPLANATION, createdTimestamp: { gte: since } } } },
		select: {
			id: true,
			title: true,
			lastUpdated: true,
			postUpdates: {
				where: { format: 'LEXICAL_Y' },
				select: { content: true },
				orderBy: { createdTimestamp: 'asc' },
			},
			outRelations: {
				where: { isSystem: false },
				select: { toPostId: true, toPost: { select: { title: true } } },
			},
		},
	});

	/** @type {string[]} */
	const failed = [];

	for (const post of posts) {
		try {
			const titles = post.outRelations.length
				? Object.fromEntries(
						post.outRelations.map(({ toPostId, toPost }) => [toPostId, toPost.title])
					)
				: undefined;
			const { html, text, image } = await run({
				job: 'render',
				rows: post.postUpdates.map(({ content }) => content),
				titles,
			});

			await prisma.html.upsert({
				where: { postId: post.id },
				create: { postId: post.id, content: html, text, image },
				update: { content: html, text, image },
			});
			console.log(`rendered ${post.title}`);
		} catch (err) {
			failed.push(post.title);
			console.error(`FAILED   ${post.title}: not rendered`, err);
		}
	}

	return failed;
};

const finish = async (/** @type {number} */ code) => {
	await prisma.$disconnect();
	process.exit(code);
};

try {
	if (Date.now() < PX_WIDTHS_SINCE.getTime()) {
		console.log('skipped, px widths are not deployed yet');
		await finish(0);
	}

	const started = new Date();
	const { stats, failed } = await migratePosts(
		prisma,
		{ migrate: (rows) => run({ job: 'migrate', rows }), terminate: async () => {} },
		{ dryRun, onlyTitle, explanation: EXPLANATION, savedBefore: PX_WIDTHS_SINCE }
	);

	console.log(dryRun ? 'dry run' : 'done', { ...stats, ms: Date.now() - started.getTime() });

	if (failed.length) {
		console.error('NOT MIGRATED (old percentages read as px)', failed);
	}

	const notRendered = dryRun ? [] : await renderMigratedPosts(started);

	if (notRendered.length) {
		console.error('NOT RENDERED (cache bust them)', notRendered);
	}

	await finish(dryRun && failed.length ? 1 : 0);
} catch (err) {
	console.error(err);
	await finish(1);
}
