import { env } from '$env/dynamic/private';

const { AUTH_KAPPA_ID, AUTH_KAPPA_SECRET } = env;
const ISSUER = env.AUTH_KAPPA_ISSUER || 'https://kappa.wiki/api/auth';

export const LOGIN_PROVIDER = AUTH_KAPPA_ID ? 'kappa' : 'twitch';

if (AUTH_KAPPA_ID && !AUTH_KAPPA_SECRET) {
	console.error(new Error('AUTH_KAPPA_ID is set, but AUTH_KAPPA_SECRET is not.'));
	process.exit(1);
}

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
