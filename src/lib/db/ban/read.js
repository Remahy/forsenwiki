import prisma from '$lib/prisma.server';

/**
 * @param {string} userId
 */
export const isUserBlocked = async (userId) => {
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
		return true;
	}

	const ban = await prisma.ban.findFirst({
		where: { twitchId: { in: twitchIds } },
		select: { twitchId: true },
	});

	return ban !== null;
};
