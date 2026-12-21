import toHTML from '$lib/worker/toHTML';
import { LEXICAL_Y } from '$lib/y/rows';

/**
 * @param {string} update
 * @param {import('$lib/y/rows').YPostUpdateFormat} [format]
 * @param {Record<string, string>} [titles]
 * @param {boolean} [hasPercentWidths]
 */
export const updateToHTML = async (update, format = LEXICAL_Y, titles, hasPercentWidths) => {
	try {
		const result = await toHTML({ config: 'article', update, format, titles, hasPercentWidths });

		return result;
	} catch (err) {
		console.error(err);
		throw 500;
	}
};
