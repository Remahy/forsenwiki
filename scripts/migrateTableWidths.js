// Runs on launch (start.sh). Converts the old percentage table widths to px in posts nobody has saved since the switch.
//
// --dry-run       Write nothing.
// --title <title> Only this post.

import dotenv from 'dotenv';
import dotenvExpand from 'dotenv-expand';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.ts';
import { createMigrator, migratePosts } from './lexicalMigrator.js';

dotenvExpand.expand(dotenv.config());

// Set to when px widths went live. Our own rows come after it, so a converted post isn't picked up again.
const PX_WIDTHS_SINCE = new Date('2026-12-21T14:19:00Z');

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const onlyTitle = args.includes('--title') ? args[args.indexOf('--title') + 1] : null;

const HEAP_LIMIT_MB = Number(process.env.LAYOUT_MIGRATION_HEAP_MB) || 2048;

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });
const migrator = createMigrator(
	HEAP_LIMIT_MB,
	new URL('../src/lib/worker/migrateTableWidths/worker.js', import.meta.url)
);

const finish = async (/** @type {number} */ code) => {
	await migrator.terminate();
	await prisma.$disconnect();
	process.exit(code);
};

try {
	if (Date.now() < PX_WIDTHS_SINCE.getTime()) {
		console.log('skipped, px widths are not deployed yet');
		await finish(0);
	}

	const started = Date.now();
	const { stats, failed } = await migratePosts(prisma, migrator, {
		dryRun,
		onlyTitle,
		explanation: 'Converted table column widths from percentages to pixels.',
		savedBefore: PX_WIDTHS_SINCE,
	});

	console.log(dryRun ? 'dry run' : 'done', { ...stats, ms: Date.now() - started });

	if (failed.length) {
		console.error('NOT MIGRATED (old percentages read as px)', failed);
	}

	await finish(dryRun && failed.length ? 1 : 0);
} catch (err) {
	console.error(err);
	await finish(1);
}
