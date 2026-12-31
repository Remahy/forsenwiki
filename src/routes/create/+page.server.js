import { error } from '@sveltejs/kit';

export async function load({ locals }) {
	try {
		const { default: initialUpdate } = await import('#lib/worker/initialUpdate/index.js');

		const initUpdate = await initialUpdate();

		if (!initUpdate) {
			return error(500);
		}

		return {
			initialUpdate: initUpdate,
			banMessage: locals.banMessage,
		};
	} catch (err) {
		if (typeof err === 'number') {
			return error(err);
		}

		throw err;
	}
}
