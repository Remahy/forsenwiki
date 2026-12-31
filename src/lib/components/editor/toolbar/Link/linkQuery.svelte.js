import { getContent } from '#lib/api/content/index.js';
import { getContentIdFromTitle } from '#lib/utils/contentTitle.js';
import { getLinkQuery, getLinkTarget } from './linkTarget';

/**
 * @param {{ url: string, isInternal: boolean, internalId: string | null | undefined }} link
 * @param {() => void} [onfill]
 */
export const createLinkQuery = (link, onfill) => {
	const initialQuery = getLinkQuery(link);
	let query = $state(initialQuery);

	const contentId = getContentIdFromTitle(getLinkTarget(link)?.title ?? '');

	if (contentId) {
		getContent(contentId)
			.then((res) => (res.ok ? res.json() : null))
			.then((content) => {
				// Only until the user starts typing.
				if (content?.name && query === initialQuery) {
					query = content.name;
					onfill?.();
				}
			})
			.catch((err) => {
				console.error('Failed loading content name', err);
			});
	}

	return {
		get value() {
			return query;
		},
		set value(value) {
			query = value;
		},
	};
};
