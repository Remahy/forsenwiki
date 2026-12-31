import {
	CONTENT_PATH,
	DISCLAIMER_TAGS,
	WIKI_PATH,
	Y_POST_TYPES,
} from '#lib/constants/constants.js';
import { DOMAIN, STATIC_DOMAIN } from '#lib/environment/environment.js';
import prisma from '#lib/prisma.server.js';
import { getShouldCacheBust } from '#lib/utils/cacheBust.js';

/** @typedef {{ path: string, lastUpdated?: string, image?: string }} SitemapEntry */

// The most URLs one sitemap may list.
export const SITEMAP_SIZE = 50_000;

const readArticles = async () => {
	const res = await prisma.yPost.findMany({
		where: { outRelations: { some: { isSystem: true, toPostId: Y_POST_TYPES.ARTICLE } } },
		orderBy: { createdTimestamp: 'desc' },
		select: { title: true, lastUpdated: true },
	});

	return res.map(({ title, lastUpdated }) => ({
		path: `${WIKI_PATH}${title}`,
		lastUpdated: lastUpdated.toISOString(),
	}));
};

const readContent = async () => {
	const res = await prisma.content.findMany({
		orderBy: { createdTimestamp: 'desc' },
		select: {
			id: true,
			type: true,
			hash: true,
			createdTimestamp: true,
			description: {
				select: {
					lastUpdated: true,
					outRelations: { where: { toPostId: DISCLAIMER_TAGS.NSFW }, select: { toPostId: true } },
				},
			},
		},
	});

	return res.map(({ id, type, hash, createdTimestamp, description }) => ({
		path: `${CONTENT_PATH}${id}`,
		lastUpdated: (description?.lastUpdated ?? createdTimestamp).toISOString(),
		image:
			type === 'image' && !description?.outRelations.length
				? `${STATIC_DOMAIN}/${hash}`
				: undefined,
	}));
};

// No lastmod, they have no edit dates of their own.
const STATIC_PAGES = [
	'/create',
	'/search',
	'/activity',
	'/about',
	'/terms',
	'/privacy',
	'/dmca',
].map((path) => ({ path }));

/** @type {Map<string, number>} */
const cacheBustRateLimit = new Map();

/** @type {Promise<SitemapEntry[][]> | null} */
let pages = null;

const readPages = async () => {
	/** @type {SitemapEntry[]} */
	const entries = [...(await Promise.all([readArticles(), readContent()])).flat(), ...STATIC_PAGES];

	return Array.from({ length: Math.ceil(entries.length / SITEMAP_SIZE) }, (_, index) =>
		entries.slice(index * SITEMAP_SIZE, (index + 1) * SITEMAP_SIZE)
	);
};

/** @returns {Promise<SitemapEntry[][]>} */
export const getSitemapPages = () => {
	if (getShouldCacheBust(cacheBustRateLimit, 'sitemap', 3_600_000) || !pages) {
		// Requests during a read share it, and a failed read is retried.
		pages = readPages().catch((err) => {
			pages = null;
			throw err;
		});
	}

	return pages;
};

/**
 * @param {string} tag
 * @param {Array<string | false | undefined>} children
 */
export const toXMLElement = (tag, children) =>
	[`\t<${tag}>`, ...children.filter(Boolean).map((child) => `\t\t${child}`), `\t</${tag}>`].join(
		'\n'
	);

/** @param {string} body */
export const toXMLResponse = (body) =>
	new Response(`<?xml version="1.0" encoding="UTF-8" ?>\n${body}`, {
		headers: { 'Content-Type': 'application/xml' },
	});

/** @param {number} page */
export const getSitemapPagePath = (page) => `${DOMAIN}/sitemap-${page}.xml`;
