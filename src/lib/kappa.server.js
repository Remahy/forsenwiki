import { createRemoteJWKSet, jwtVerify } from 'jose';
import { env } from '$env/dynamic/private';

const { AUTH_KAPPA_ID, AUTH_KAPPA_SECRET } = env;
const ISSUER = env.AUTH_KAPPA_ISSUER || 'https://kappa.wiki/api/auth';

const LOGOUT_EVENT = 'http://schemas.openid.net/event/backchannel-logout';

export const LOGIN_PROVIDER = AUTH_KAPPA_ID ? 'kappa' : 'twitch';

if (AUTH_KAPPA_ID && !AUTH_KAPPA_SECRET) {
	console.error(new Error('AUTH_KAPPA_ID is set, but AUTH_KAPPA_SECRET is not.'));
	process.exit(1);
}

const keys = createRemoteJWKSet(new URL(`${ISSUER}/jwks`));

/**
 * @returns {import('@auth/core/providers').OIDCConfig<{ sub: string, name: string, picture?: string }>}
 */
export const getKappaProvider = () => ({
	id: 'kappa',
	name: 'kappa.wiki',
	type: 'oidc',
	issuer: ISSUER,
	clientId: AUTH_KAPPA_ID,
	clientSecret: AUTH_KAPPA_SECRET,
	authorization: { params: { scope: 'openid profile' } },
	checks: ['pkce', 'state'],
	profile: ({ sub, name, picture }) => ({ id: sub, name, image: picture }),
});

/**
 * Also logs the person out of kappa.wiki and the other wikis.
 * @param {string} idToken
 */
export const endKappaSession = async (idToken) => {
	const res = await fetch(`${ISSUER}/oauth2/end-session`, {
		method: 'POST',
		body: new URLSearchParams({ id_token_hint: idToken, client_id: AUTH_KAPPA_ID ?? '' }),
		signal: AbortSignal.timeout(8000),
	});

	if (!res.ok) {
		throw new Error(`kappa.wiki could not log out: ${res.status} ${await res.text()}`);
	}
};

/**
 * @param {string} token
 * @param {string} typ
 * @param {string[]} requiredClaims
 */
const verifyToken = async (token, typ, requiredClaims) => {
	if (!AUTH_KAPPA_ID) {
		throw new Error('This wiki does not use kappa.wiki.');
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
 * @returns {Promise<string>} The kappa.wiki session that ended.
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
