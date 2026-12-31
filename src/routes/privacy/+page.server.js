import { AUTH_KAPPA_ISSUER } from '$app/env/private';

export const load = () => ({ hasKappaWiki: Boolean(AUTH_KAPPA_ISSUER) });
