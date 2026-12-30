import { page } from '$app/state';

/**
 * Null while uploads are off.
 * @returns {import('./limits').UploadLimits | null}
 */
export const getPageLimits = () => page.data.uploadLimits;
