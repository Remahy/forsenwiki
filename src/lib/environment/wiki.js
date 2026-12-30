import { env } from '$env/dynamic/public';
import { DOMAIN } from './environment';

export const WIKI_NAME = env.PUBLIC_WIKI_NAME ?? '';
export const SITE_NAME = `Community ${WIKI_NAME}`;
export const STREAMER_NAME = env.PUBLIC_STREAMER_NAME ?? '';
export const HOST = DOMAIN.replace(/^https?:\/\//, '');
export const LOGO_URL = env.PUBLIC_LOGO_URL;
export const FAVICON_URL = env.PUBLIC_FAVICON_URL;

export const LEGAL_NAME = env.PUBLIC_LEGAL_NAME || WIKI_NAME;
export const EMAIL_DOMAIN = env.PUBLIC_EMAIL_DOMAIN || HOST;
export const REPOSITORY_URL = env.PUBLIC_REPOSITORY_URL ?? '';

export const KAPPA_NAME = env.PUBLIC_KAPPA_NAME;
export const KAPPA_HOST = env.PUBLIC_KAPPA_HOST;

export const LAUNCH_DATE = env.PUBLIC_LAUNCH_DATE;
export const DISCORD_URL = env.PUBLIC_DISCORD_URL;
export const DISCORD_NAME = env.PUBLIC_DISCORD_NAME ?? '';
/** Channel names. */
export const WIKI_TWITCH = env.PUBLIC_WIKI_TWITCH;
export const WATCH_TWITCH = env.PUBLIC_WATCH_TWITCH;
