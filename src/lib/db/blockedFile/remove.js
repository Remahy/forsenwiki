import { emitActivity } from '#lib/db/activity/emit.js';
import { deleteContent } from '#lib/db/content/delete.js';
import prisma from '#lib/prisma.server.js';

/**
 * Files that KappaWiki blocked. It also refuses new uploads of them, so no block is saved here.
 * @param {{ hash: string, reason: string }[]} blockedFiles
 */
export const removeBlockedFiles = async (blockedFiles) => {
	for (const { hash, reason } of blockedFiles) {
		const content = await prisma.content.findUnique({ where: { hash }, select: { id: true } });

		if (!content) {
			continue;
		}

		const { activity } = await deleteContent(content.id, null, {
			isForced: true,
			explanation: `Blocked. Reason: ${reason}`,
		});

		if (activity) {
			await emitActivity({ id: activity.id });
		}
	}
};
