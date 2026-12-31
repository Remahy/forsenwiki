import {
	CLOUDFLARE_API_TOKEN,
	CLOUDFLARE_STATIC_ZONE_ID,
	CLOUDFLARE_ZONE_ID,
} from '$app/env/private';
import { DOMAIN, STATIC_DOMAIN } from './environment/environment';
import { getPostPath, isContentTitle } from './utils/contentTitle';

const STATIC_ZONE_ID = CLOUDFLARE_STATIC_ZONE_ID || CLOUDFLARE_ZONE_ID;

const headers = new Headers({
	'content-type': 'application/json',
	Authorization: `Bearer ${CLOUDFLARE_API_TOKEN || ''}`,
});

// Maximum Cloudflare purges per request.
const MAX_FILES_PER_PURGE = 30;

// x-sveltekit-invalidated has one digit per server load, the root layout then the page. Client
// navigations ask for "01", or "11" when the root layout reruns too.
/**
 * @param {string} path
 */
const pageURLs = (path) => [
	new URL(path, DOMAIN).href,
	new URL(`${path}/__data.json?x-sveltekit-invalidated=01`, DOMAIN).href,
	new URL(`${path}/__data.json?x-sveltekit-invalidated=11`, DOMAIN).href,
];

/**
 * @param {string} title
 */
const postURLs = (title) => [
	...pageURLs(`/w/${title}`),
	...pageURLs(`/w/${title}/edit`),
	// A content's description is shown on the content's page.
	...(isContentTitle(title) ? pageURLs(getPostPath(title)) : []),
];

/**
 * @param {string} zoneId
 * @param {Array<string | { url: string, headers?: Record<string, string> }>} files
 */
const purge = async (zoneId, files) => {
	const url = `https://api.cloudflare.com/client/v4/zones/${zoneId}/purge_cache`;

	try {
		const res = await fetch(url, { method: 'POST', body: JSON.stringify({ files }), headers });
		const json = await res.json().catch(() => null);

		if (!res.ok || !json?.success) {
			console.warn(`Cloudflare cache purge failed (${res.status}):`, JSON.stringify(json?.errors));
		}
	} catch (err) {
		console.warn(err);
	}
};

/**
 * @param {string[]} titles
 */
export const invalidatePostCache = async (titles) => {
	if (!CLOUDFLARE_API_TOKEN || !CLOUDFLARE_ZONE_ID) {
		return;
	}

	const files = [...new Set(titles.filter(Boolean))].flatMap(postURLs);

	for (let index = 0; index < files.length; index += MAX_FILES_PER_PURGE) {
		await purge(CLOUDFLARE_ZONE_ID, files.slice(index, index + MAX_FILES_PER_PURGE));
	}
};

/** @param {string} hash */
export const invalidateFileCache = async (hash) => {
	if (!CLOUDFLARE_API_TOKEN || !STATIC_ZONE_ID) {
		return;
	}

	const file = `${STATIC_DOMAIN}/${hash}`;

	// Videos are loaded with an Origin, which Cloudflare keeps as another copy.
	// https://developers.cloudflare.com/api/resources/cache/methods/purge/
	await purge(STATIC_ZONE_ID, [{ url: file }, { url: file, headers: { Origin: DOMAIN } }]);
};

const validationURL = 'https://api.cloudflare.com/client/v4/user/tokens/verify';

export const validateToken = async () => {
	const res = await fetch(validationURL, { method: 'GET', headers });

	const json = await res.json();

	return json.success;
};
