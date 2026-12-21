import { getContent } from '$lib/api/content';
import { getContentIdFromTitle } from '$lib/utils/contentTitle';
import { getLinkQuery, getLinkTarget } from './linkTarget';

/** @param {{ url: string, isInternal: boolean, internalId: string | null | undefined }} link */
export const createLinkQuery = (link) => {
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
