import prisma from '#lib/prisma.server.js';
import { NSFW_TAG } from '#lib/db/search/conditions.js';
import { isUploadHash } from '#lib/utils/sha256.js';

const FILES_AT_ONCE = 100;

/**
 * All files of this wiki, for `saveList`. The first batch is empty if there are none.
 * @returns {AsyncGenerator<import('#lib/s3/storage.server.js').ListedFile[]>}
 */
export async function* getFileBatches() {
	let lastId = '';

	do {
		const contents = await prisma.content.findMany({
			where: { id: { gt: lastId } },
			orderBy: { id: 'asc' },
			take: FILES_AT_ONCE,
			select: {
				id: true,
				hash: true,
				name: true,
				createdTimestamp: true,
				authorId: true,
				description: { select: { outRelations: NSFW_TAG } },
				author: {
					select: {
						accounts: { where: { provider: 'kappa' }, select: { providerAccountId: true } },
					},
				},
			},
		});

		// External links are left out.
		yield contents
			.filter(({ hash }) => isUploadHash(hash))
			.map(({ id, hash, name, createdTimestamp, description, author, authorId }) => ({
				hash,
				contentId: id,
				name: name || 'Uploaded file',
				isNSFW: !!description?.outRelations.length,
				uploaderId: author.accounts[0]?.providerAccountId ?? null,
				authorId,
				createdAt: createdTimestamp,
			}));

		lastId = contents.length === FILES_AT_ONCE ? contents[FILES_AT_ONCE - 1].id : '';
	} while (lastId);
}
