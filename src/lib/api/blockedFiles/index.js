const headers = new Headers({ 'content-type': 'application/json' });

/**
 * @param {string} hash
 * @param {string} reason
 */
export const blockFile = (hash, reason) => {
	const body = JSON.stringify({ hash, reason });

	return fetch('/api/blocked-files', { method: 'POST', body, headers });
};

/** @param {string} hash */
export const unblockFile = (hash) =>
	fetch(`/api/blocked-files/${hash}`, { method: 'DELETE', headers });
