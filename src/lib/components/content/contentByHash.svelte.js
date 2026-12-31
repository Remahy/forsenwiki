import { getContentByHash } from '#lib/api/content/index.js';
import { isUploadHash } from '#lib/utils/sha256.js';

/** @param {() => string | null | undefined} getHash */
export const createContentByHash = (getHash) => {
	let content = $state(/** @type {{ id: string, name: string } | null} */ (null));

	$effect(() => {
		const hash = getHash();
		content = null;

		if (!isUploadHash(hash)) {
			return;
		}

		let isCurrent = true;

		getContentByHash(/** @type {string} */ (hash))
			.then((res) => (res.ok ? res.json() : null))
			.then((result) => {
				if (isCurrent) {
					content = result;
				}
			})
			.catch((err) => {
				console.error('Failed loading content', err);
			});

		return () => {
			isCurrent = false;
		};
	});

	return {
		get current() {
			return content;
		},
	};
};
