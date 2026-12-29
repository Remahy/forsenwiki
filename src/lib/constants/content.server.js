import { building } from '$app/environment';
import { DOMAIN } from '$lib/environment/environment';
import { getWikiLink } from '$lib/utils/externalLink';
import { hashLink } from '$lib/utils/hashLink.server';

export const WIKI_LINK_HASH = building ? '' : hashLink(getWikiLink(DOMAIN));
