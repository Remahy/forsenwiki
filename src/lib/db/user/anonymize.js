import prisma from '#lib/prisma.server.js';

/**
 * @param {string} userId
 * @param {string} [sessionToken] A session to keep, so user can properly log out.
 */
export const anonymizeUser = (userId, sessionToken = '') =>
	prisma.$transaction([
		prisma.user.update({
			where: { id: userId },
			data: {
				name: 'Deleted account',
				email: null,
				emailVerified: null,
				image: null,
				createdAt: new Date(0),
			},
		}),
		prisma.account.deleteMany({ where: { userId } }),
		prisma.session.deleteMany({ where: { userId, sessionToken: { not: sessionToken } } }),
	]);
