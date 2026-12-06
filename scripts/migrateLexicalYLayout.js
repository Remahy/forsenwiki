// Runs on launch (start.sh): the editor opens posts on an older layout read only. The migration is a system row, so
// history keeps the older rows. Workers have a heap limit (~1.2 KB per character); a post over it is logged and skipped.
//
// --dry-run       Write nothing.
// --title <title> Only this post.

import dotenv from 'dotenv';
import dotenvExpand from 'dotenv-expand';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.ts';
import { createMigrator, migratePosts } from './lexicalMigrator.js';

dotenvExpand.expand(dotenv.config());

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const onlyTitle = args.includes('--title') ? args[args.indexOf('--title') + 1] : null;

const HEAP_LIMIT_MB = Number(process.env.LAYOUT_MIGRATION_HEAP_MB) || 2048;

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });
const migrator = createMigrator(HEAP_LIMIT_MB);

try {
	const started = Date.now();
	const { stats, failed } = await migratePosts(prisma, migrator, { dryRun, onlyTitle });

	console.log(dryRun ? 'dry run' : 'done', { ...stats, ms: Date.now() - started });

	if (failed.length) {
		console.error('NOT MIGRATED (opens read only)', failed);
	}

	await migrator.terminate();
	await prisma.$disconnect();
	process.exit(dryRun && failed.length ? 1 : 0);
} catch (err) {
	console.error(err);
	await migrator.terminate();
	await prisma.$disconnect();
	process.exit(1);
}
