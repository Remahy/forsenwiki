import prisma from '#lib/prisma.server.js';

/** @param {string[]} hashes */
export const getBlockedFiles = (hashes) =>
	prisma.blockedFile.findMany({
		where: { hash: { in: hashes } },
		select: { hash: true, reason: true },
	});

/** @param {{ reason: string }} blockedFile */
export const getBlockedFileMessage = ({ reason }) => `This file is blocked. Reason: ${reason}`;
