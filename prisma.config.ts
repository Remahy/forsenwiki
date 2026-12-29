import dotenv from 'dotenv';
import dotenvExpand from 'dotenv-expand';
import { defineConfig } from 'prisma/config';

dotenvExpand.expand(dotenv.config());

export default defineConfig({
	schema: 'prisma/schema.prisma',
	migrations: {
		path: 'prisma/migrations',
	},
	datasource: {
		// `prisma generate` also runs where there is no database.
		url: process.env.DATABASE_URL ?? '',
	},
});
