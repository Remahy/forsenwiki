import { initializeEmblaForArticle } from '$lib/components/editor/plugins/Gallery/embla.js';
import { initializeZoomForImgElements } from '$lib/components/editor/plugins/Gallery/zoom.js';
import { addHeadingLinks } from '$lib/components/editor/plugins/Heading/headingLinks.js';

/** @type {import('svelte/attachments').Attachment<HTMLElement>} */
export const initializeArticle = (article) => {
	const cleanups = [
		initializeEmblaForArticle(article),
		initializeZoomForImgElements(article),
		addHeadingLinks(article),
	];

	return () => {
		cleanups.forEach((fn) => fn());
	};
};
