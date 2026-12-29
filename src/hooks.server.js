import { building } from '$app/environment';
import { json } from '@sveltejs/kit';
import { sequence } from '@sveltejs/kit/hooks';
import prisma, { Permissions } from '$lib/prisma.server';
import { env } from '$env/dynamic/private';
import { env as publicEnv } from '$env/dynamic/public';
import { validateToken } from '$lib/cloudflare.server';
import { getBlockMessage } from '$lib/db/ban/read';
import { checkLogin } from '$lib/kappa.server';
import { startCachePruning } from '$lib/db/cache/prune';
import { startContentPruning } from '$lib/db/content/prune';
import { getPreferences } from '$lib/utils/preferences';
import { handle as authenticationHandle } from './auth';

import '$lib/goatcounter.server';

const requiredSettings = /** @type {const} */ ([
	'PUBLIC_DOMAIN',
	'PUBLIC_STATIC_DOMAIN',
	'PUBLIC_WIKI_NAME',
	'PUBLIC_STREAMER_NAME',
	'PUBLIC_REPOSITORY_URL',
]);
const missingSettings = requiredSettings.filter((name) => !publicEnv[name]);

if (!building && missingSettings.length) {
	throw new Error(`Environment values have not been set: ${missingSettings.join(', ')}`);
}

if (env.CLOUDFLARE_API_TOKEN && env.CLOUDFLARE_ZONE_ID && !building) {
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

const READ_METHODS = ['GET', 'HEAD', 'OPTIONS'];
// These save nothing.
const UNCHECKED_PATHS = ['/api/adonis/frontpage', '/api/content/validate', '/api/utils/youtube'];
const ALLOWED_WHEN_BANNED = [
	'/api/adonis/frontpage',
	'/api/user',
	'/api/user/settings',
	'/api/utils/youtube',
];

/** @type {import('@sveltejs/kit').Handle} */
async function authorizationHandle({ event, resolve }) {
	// Protect paths here.
	// https://authjs.dev/reference/sveltekit#per-path

	const session = await event.locals.auth();

	event.locals.isModerator = false;
	event.locals.isBlocked = false;

	if (session?.user?.id) {
		const userId = session.user.id;
		const [blockMessage, permission] = await Promise.all([
			getBlockMessage(userId),
			prisma.permission.findFirst({ where: { userId, type: Permissions.MODERATE } }),
		]);

		event.locals.isBlocked = blockMessage !== null;
		event.locals.isModerator = !event.locals.isBlocked && permission !== null;

		const { kappaLogin } = event.locals;
		const { pathname } = event.url;
		const isReading = READ_METHODS.includes(event.request.method);
		const login =
			kappaLogin && !isReading && !UNCHECKED_PATHS.includes(pathname)
				? await checkLogin(kappaLogin.accessToken)
				: null;

		// KappaWiki's logout message doesn't arrive if this wiki was down.
		if (kappaLogin && login && !login.isActive) {
			await prisma.session.deleteMany({ where: { kappaSessionId: kappaLogin.sessionId } });

			return json(
				{
					message:
						'You have been logged out. Reload the page and log in again. Drafts are kept in your browser.',
				},
				{ status: 401 }
			);
		}

		const message = login?.banMessage ?? blockMessage;

		if (message && !isReading && !ALLOWED_WHEN_BANNED.includes(pathname)) {
			return json({ message }, { status: 403 });
		}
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
