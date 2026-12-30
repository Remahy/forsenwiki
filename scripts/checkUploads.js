// Lists the uploads whose file in storage is missing, or isn't what was recorded when it was uploaded.
// Changes nothing.

import dotenv from 'dotenv';
import dotenvExpand from 'dotenv-expand';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.ts';
import { LINK_CONTENT_TYPE } from '../src/lib/constants/content.js';
import { createBucket } from '../src/lib/s3/bucket.server.js';

dotenvExpand.expand(dotenv.config());

const CHECKS_AT_ONCE = 20;

const {
	CLOUDFLARE_R2_ACCESS_KEY_ID: accessKeyId = '',
	CLOUDFLARE_R2_SECRET_ACCESS_KEY: secretAccessKey = '',
	CLOUDFLARE_R2_ENDPOINT: endpoint = '',
	CLOUDFLARE_R2_BUCKET_NAME: bucket = '',
} = process.env;

if (!secretAccessKey || !endpoint || !bucket) {
	throw new Error('The CLOUDFLARE_R2_* values are not set.');
}

const storage = createBucket({ endpoint, accessKeyId, secretAccessKey, bucket });

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

/**
 * @param {{ hash: string, contentType: string | null }} content
 */
const getError = async (content) => {
	try {
		const { type, message } = await storage.confirm(content);

		return type === 'missing' ? 'Missing from storage.' : message;
	} catch (err) {
		return `Could not be checked: ${err}`;
	}
};

async function main() {
	const contents = await prisma.content.findMany({
		where: { OR: [{ type: null }, { type: { not: LINK_CONTENT_TYPE } }] },
		select: { id: true, hash: true, name: true, contentType: true, authorId: true },
		orderBy: { createdTimestamp: 'asc' },
	});

	let count = 0;

	for (let index = 0; index < contents.length; index += CHECKS_AT_ONCE) {
		const batch = contents.slice(index, index + CHECKS_AT_ONCE);
		const errors = await Promise.all(batch.map(getError));

		batch.forEach(({ id, hash, name, authorId }, at) => {
			if (errors[at]) {
				count++;
				console.log(`/content/${id} "${name}" by ${authorId}, ${hash}: ${errors[at]}`);
			}
		});
	}

	console.log(`${count} of ${contents.length} uploads don't match.`);
}

try {
	await main();
} finally {
	await prisma.$disconnect();
}
