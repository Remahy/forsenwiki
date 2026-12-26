import { LINK_CONTENT_TYPE } from '$lib/constants/content';

/**
 * @satisfies {Prisma.Prisma.ContentWhereInput}
 */
export const UNCONFIRMED_UPLOAD = {
	activities: { none: {} },
	usedIn: { none: {} },
	OR: [{ type: null }, { type: { not: LINK_CONTENT_TYPE } }],
};
