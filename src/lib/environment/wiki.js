import { env } from '$env/dynamic/public';
import { DOMAIN } from './environment';

export const WIKI_NAME = env.PUBLIC_WIKI_NAME ?? '';
export const SITE_NAME = `Community ${WIKI_NAME}`;
export const STREAMER_NAME = env.PUBLIC_STREAMER_NAME ?? '';
export const HOST = DOMAIN.replace(/^https?:\/\//, '');
