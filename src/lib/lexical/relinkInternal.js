import { getPostPath } from '#lib/utils/contentTitle.js';

/**
 * @param {import('lexical').SerializedEditorState} json
 * @param {Record<string, string>} titles
 */
export const relinkInternal = (json, titles) => {
	/** @param {any} node */
	const visit = (node) => {
		const title = node.type === 'a-link' && node.isInternal && titles[node.internalId];

		if (title) {
			const hashAt = node.url.indexOf('#');

			node.url = `${getPostPath(title)}${hashAt === -1 ? '' : node.url.slice(hashAt)}`;
		}

		node.children?.forEach(visit);
	};

	visit(json.root);

	return json;
};
