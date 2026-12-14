import { dev } from '$app/environment';

import { Y_POST_TYPES } from '$lib/constants/constants';
import { createKeepAliveWorker } from '../keepAliveWorker';

// @ts-ignore
import workerPath from './worker?modulePath';

/** @type {(data: {}) => Promise<string>} */
const run = createKeepAliveWorker(workerPath, { name: 'initialUpdate', idleTimeout: 0 });

/** @type {Map<string, Promise<string>>} */
const initialUpdates = new Map();

/**
 * @param {import('$lib/constants/constants').Y_POST_TYPES_VALUES} [type]
 * @returns {Promise<string>}
 */
export default function initialUpdate(type = Y_POST_TYPES.ARTICLE) {
	// Cache the promise, so concurrent first calls share one worker.
	let initialUpdatePromise = initialUpdates.get(type);

	if (!initialUpdatePromise) {
		initialUpdatePromise = (async () => {
			if (dev) {
				const { initialUpdateWorker } = await import('./worker');

				return initialUpdateWorker({ type });
			}

			return run({ type });
		})();

		initialUpdates.set(type, initialUpdatePromise);

		initialUpdatePromise.catch(() => {
			initialUpdates.delete(type);
		});
	}

	return initialUpdatePromise;
}
