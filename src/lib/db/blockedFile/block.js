import { deleteContent } from '#lib/db/content/delete.js';
import prisma from '#lib/prisma.server.js';
import { storage } from '#lib/s3/storage.server.js';

/** @param {{ hash: string, reason: string, userId: string }} arg1 */
export const blockFile = async ({ hash, reason, userId }) => {
	const block = { reason, blockedById: userId };

	await prisma.blockedFile.upsert({
		where: { hash },
		create: { hash, ...block },
		update: block,
	});

	// Before its row, so that moderators can still find the file and try again if this fails.
	await storage?.delete(hash);
	await storage?.clearCache?.(hash);

	const content = await prisma.content.findUnique({ where: { hash }, select: { id: true } });

	return content ? deleteContent(content.id, userId, { isForced: true }) : null;
};
