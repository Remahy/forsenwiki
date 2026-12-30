import { page } from '$app/state';

/** @returns {import('./limits').UploadLimits} */
export const getPageLimits = () => page.data.uploadLimits;
