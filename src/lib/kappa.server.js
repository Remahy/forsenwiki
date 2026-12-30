import { createRemoteJWKSet, jwtVerify } from 'jose';
import { env } from '$env/dynamic/private';
import { env as publicEnv } from '$env/dynamic/public';

const { AUTH_KAPPA_ID, AUTH_KAPPA_SECRET, AUTH_KAPPA_ISSUER: ISSUER = '' } = env;

const LOGOUT_EVENT = 'http://schemas.openid.net/event/backchannel-logout';
// https://openid.net/specs/openid-risc-1_0-final.html#account-purged
const ACCOUNT_PURGED = 'https://schemas.openid.net/secevent/risc/event-type/account-purged';

export const LOGIN_PROVIDER = AUTH_KAPPA_ID ? 'kappa' : 'twitch';

const { PUBLIC_KAPPA_NAME = '', PUBLIC_KAPPA_HOST } = publicEnv;

if (AUTH_KAPPA_ID && !(AUTH_KAPPA_SECRET && ISSUER && PUBLIC_KAPPA_NAME && PUBLIC_KAPPA_HOST)) {
	console.error(
		new Error('AUTH_KAPPA_ID is set, but not all other AUTH_KAPPA_* and PUBLIC_KAPPA_* are.')
	);
	process.exit(1);
}

/** Where people manage their account, if that isn't on this wiki. */
export const ACCOUNT_URL = AUTH_KAPPA_ID ? new URL(ISSUER).origin : null;

const keys = AUTH_KAPPA_ID ? createRemoteJWKSet(new URL(`${ISSUER}/jwks`)) : null;

/**
 * @returns {import('@auth/core/providers').OIDCConfig<{ sub: string, name: string, picture?: string }>}
 */
export const getKappaProvider = () => ({
	id: 'kappa',
	name: PUBLIC_KAPPA_NAME,
	type: 'oidc',
	issuer: ISSUER,
	clientId: AUTH_KAPPA_ID,
	clientSecret: AUTH_KAPPA_SECRET,
	authorization: { params: { scope: 'openid profile' } },
	checks: ['pkce', 'state'],
	profile: ({ sub, name, picture }) => ({ id: sub, name, image: picture }),
});

/**
 * Also logs the person out of KappaWiki and the other wikis.
 * @param {string} idToken
 */
export const endKappaSession = async (idToken) => {
	const res = await fetch(`${ISSUER}/oauth2/end-session`, {
		method: 'POST',
		body: new URLSearchParams({ id_token_hint: idToken, client_id: AUTH_KAPPA_ID ?? '' }),
		signal: AbortSignal.timeout(8000),
	});

	if (!res.ok) {
		throw new Error(`Could not log out everywhere: ${res.status} ${await res.text()}`);
	}
};

/**
 * https://www.rfc-editor.org/rfc/rfc7662
 * @param {string} accessToken
 */
export const checkLogin = async (accessToken) => {
	try {
		const res = await fetch(`${ISSUER}/oauth2/introspect`, {
			method: 'POST',
			headers: { Authorization: `Basic ${btoa(`${AUTH_KAPPA_ID}:${AUTH_KAPPA_SECRET}`)}` },
			body: new URLSearchParams({ token: accessToken, token_type_hint: 'access_token' }),
			signal: AbortSignal.timeout(2000),
		});

		if (!res.ok) {
			throw new Error(`${res.status} ${await res.text()}`);
		}

		const { active, banned, ban_reason } = await res.json();

		return {
			isActive: active !== false,
			banMessage: banned ? `You are banned on all wikis. Reason: ${ban_reason}` : null,
		};
	} catch (err) {
		// People can keep saving while KappaWiki is down.
		console.warn('Could not check a login:', err);

		return { isActive: true, banMessage: null };
	}
};

/**
 * @param {string} token
 * @param {string} typ
 * @param {string[]} requiredClaims
 */
const verifyToken = async (token, typ, requiredClaims) => {
	if (!keys) {
		throw new Error('AUTH_KAPPA_ID is not set.');
	}

	const { payload } = await jwtVerify(token, keys, {
		issuer: ISSUER,
		audience: AUTH_KAPPA_ID,
		typ,
		clockTolerance: 30,
		requiredClaims,
	});

	return /** @type {Record<string, any>} */ (payload);
};

/**
 * https://openid.net/specs/openid-connect-backchannel-1_0.html#Validation
 * @param {string} token
 * @returns {Promise<string>} The KappaWiki session that ended.
 */
export const verifyLogoutToken = async (token) => {
	const { events, nonce, sid } = await verifyToken(token, 'logout+jwt', [
		'sid',
		'iat',
		'exp',
		'jti',
		'events',
	]);

	if (!events[LOGOUT_EVENT] || nonce !== undefined || typeof sid !== 'string') {
		throw new Error('Not a logout token.');
	}

	return sid;
};

/**
 * @param {string} token
 */
export const verifyAccountPurged = async (token) => {
	const { events, sub_id, toe } = await verifyToken(token, 'secevent+jwt', [
		'iat',
		'jti',
		'toe',
		'sub_id',
		'events',
	]);

	const { format, iss, sub } = sub_id;

	if (
		!events[ACCOUNT_PURGED] ||
		format !== 'iss_sub' ||
		iss !== ISSUER ||
		typeof sub !== 'string' ||
		typeof toe !== 'number'
	) {
		throw new Error('Not an account-purged event.');
	}

	return { kappaId: sub, requestedAt: new Date(toe * 1000) };
};
