export const CONTENT_IN_USE = 'CONTENT_IN_USE';
export const CONTENT_PROTECTED = 'CONTENT_PROTECTED';
export const UPLOAD_LIMIT = 'UPLOAD_LIMIT';
export const UPLOADS_OFF = 'File uploads are off right now. Reload the page later to try again.';

export const MAX_BLOCK_REASON_LENGTH = 255;

export const LINK_CONTENT_TYPE = 'link';

/** Upload hashes are bare hex, so a link's hash can never be one. */
export const LINK_HASH_PREFIX = 'link:';

/** How long an upload link works. */
export const UPLOAD_LINK_SECONDS = 60 * 60;

/** How long an upload has to reach storage before its row is cleaned up. */
export const UPLOAD_WINDOW_HOURS = 24;
