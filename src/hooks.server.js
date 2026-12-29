import { building } from '$app/environment';
import { sequence } from '@sveltejs/kit/hooks';
import prisma, { Permissions } from '$lib/prisma.server';
import { CLOUDFLARE_API_TOKEN, CLOUDFLARE_ZONE_ID } from '$env/static/private';
import { STATIC_DOMAIN } from '$lib/environment/environment';
import { validateToken } from '$lib/cloudflare.server';
import { isUserBlocked } from '$lib/db/ban/read';
import { startCachePruning } from '$lib/db/cache/prune';
import { startContentPruning } from '$lib/db/content/prune';
import { getPreferences } from '$lib/utils/preferences';
import { handle as authenticationHandle } from './auth';

import '$lib/goatcounter.server';

if (!STATIC_DOMAIN) {
	throw new Error('Environment value VITE_STATIC_DOMAIN has not been set.');
}

if (CLOUDFLARE_API_TOKEN && CLOUDFLARE_ZONE_ID && !building) {
	const result = await validateToken();
	if (!result) {
		console.error(new Error('Could not validate Cloudflare token!'));
		process.exit(1);
	}

	console.log('Cloudflare cache purging enabled.');
}

// We delete diff caches that are older than a month, and uploads that never reached storage.
if (!building) {
	startCachePruning();
	startContentPruning();
}

// https://svelte.dev/docs/kit/adapter-node#Graceful-shutdown
process.on('sveltekit:shutdown', () => prisma.$disconnect());

/** @type {import('@sveltejs/kit').Handle} */
async function authorizationHandle({ event, resolve }) {
	// Protect paths here.
	// https://authjs.dev/reference/sveltekit#per-path

	const session = await event.locals.auth();

	event.locals.isModerator = false;
	event.locals.isBlocked = false;

	if (session?.user?.id) {
		const userId = session.user.id;
		const [isBlocked, permission] = await Promise.all([
			isUserBlocked(userId),
			prisma.permission.findFirst({ where: { userId, type: Permissions.MODERATE } }),
		]);

		event.locals.isBlocked = isBlocked;
		event.locals.isModerator = !isBlocked && permission !== null;
	}

	return resolve(event);
}

/** @type {import('@sveltejs/kit').Handle} */
async function preferencesHandle({ event, resolve }) {
	const { theme, textSize } = getPreferences(event.cookies);

	return resolve(event, {
		transformPageChunk: ({ html }) =>
			html.replace('%theme%', theme).replace('%text-size%', textSize),
	});
}

export const handle = sequence(authenticationHandle, authorizationHandle, preferencesHandle);

export const handleError = async ({ error }) => {
	/** @type {Error & { status: number } | null} */
	const e = /** @type {any} */ (error instanceof Error ? error : null);

	if (e?.message.includes('exceeds limit')) {
		return {
			// @ts-ignore
			status: e.status,
			message: e.message.replace('Content-length', 'Body'),
			code: 'PAYLOAD_TOO_LARGE',
		};
	}
};
