import { DRAFTS_DATABASE, openDrafts } from '#lib/y/drafts.js';
import { deleteOldDraft } from '#lib/y/oldDraft.js';
import { BEFORE_MERGE_DATABASE, deleteBeforeMerge } from '#lib/y/beforeMerge.js';
import { DRAFT_CONTENT_DB_PREFIX } from './content';

/**
 * @param {string} name
 */
export const resetArticle = async (name) => {
	const opened = await openDrafts();

	if (!opened.ok) {
		throw new Error(opened.error.message);
	}

	const cleared = await opened.value.clear(name, { slots: 'all', captures: 'all' });

	if (!cleared.ok) {
		throw new Error(cleared.error.message);
	}

	await Promise.all([deleteOldDraft(name), deleteBeforeMerge(name)]);

	return true;
};

export const listArticles = async () => {
	const [opened, databases] = await Promise.all([openDrafts(), window.indexedDB.databases()]);
	const keys = opened.ok ? await opened.value.keys() : null;

	const old = databases
		.map(({ name }) => name)
		.filter(
			(name) =>
				name &&
				name !== DRAFTS_DATABASE &&
				name !== BEFORE_MERGE_DATABASE &&
				!name.startsWith(`${DRAFT_CONTENT_DB_PREFIX}-`)
		);

	const names = new Set([...(keys?.ok ? keys.value : []), ...old]);

	return [...names].map((name) => ({ name: /** @type {string} */ (name) }));
};
