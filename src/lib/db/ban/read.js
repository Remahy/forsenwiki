import prisma from '$lib/prisma.server';

/**
 * @param {string} userId
 */
export const isUserBlocked = async (userId) => {
	const accounts = await prisma.account.findMany({
		where: { userId, provider: 'twitch' },
		select: { providerAccountId: true },
	});

	if (!accounts.length) {
		return true;
	}

	const ban = await prisma.ban.findFirst({
		where: { twitchId: { in: accounts.map(({ providerAccountId }) => providerAccountId) } },
		select: { twitchId: true },
	});

	return ban !== null;
};
