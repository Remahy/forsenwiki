import prisma from '#lib/prisma.server.js';

/**
 * Returns why someone can't change anything on this wiki, or null.
 * @param {string} userId
 */
export const getBlockMessage = async (userId) => {
	const accounts = await prisma.account.findMany({
		where: { userId },
		select: { provider: true, providerAccountId: true, twitchId: true },
	});
	const twitchIds = accounts
		.map(({ provider, providerAccountId, twitchId }) =>
			provider === 'twitch' ? providerAccountId : twitchId
		)
		.filter((id) => id !== null);

	if (!twitchIds.length) {
		return 'Forbidden';
	}

	const ban = await prisma.ban.findFirst({
		where: { twitchId: { in: twitchIds } },
		select: { reason: true },
	});

	if (!ban) {
		return null;
	}

	return ban.reason
		? `You are banned on this wiki. Reason: ${ban.reason}`
		: 'You are banned on this wiki.';
};
