import { PUBLIC_CLOUDFLARE_IMAGES, PUBLIC_DOMAIN, PUBLIC_STATIC_DOMAIN } from '$app/env/public';
import { IS_APPLE } from './utils';

// Shortcut labels follow each platform, e.g. ⌘⇧Z on Apple and Ctrl+Shift+Z elsewhere.
export const ctrlKey = IS_APPLE ? '⌘' : 'Ctrl+';
export const shiftKey = IS_APPLE ? '⇧' : 'Shift+';

export const STATIC_DOMAIN = PUBLIC_STATIC_DOMAIN ?? '';
export const DOMAIN = PUBLIC_DOMAIN ?? '';
export const CLOUDFLARE_IMAGES = PUBLIC_CLOUDFLARE_IMAGES !== 'false';
