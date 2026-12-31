import { building } from '$app/env';
import { DOMAIN } from '#lib/environment/environment.js';
import { getWikiLink } from '#lib/utils/externalLink.js';
import { hashLink } from '#lib/utils/hashLink.server.js';

export const WIKI_LINK_HASH = building ? '' : hashLink(getWikiLink(DOMAIN));
