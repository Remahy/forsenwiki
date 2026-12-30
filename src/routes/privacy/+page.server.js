import { env } from '$env/dynamic/private';

export const load = () => ({ hasKappaWiki: Boolean(env.AUTH_KAPPA_ISSUER) });
