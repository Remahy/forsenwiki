import { building } from '$app/env';
import { ErrorWithCode } from '#lib/errors/ErrorWithCode.js';
import { ACCOUNT_URL, WIKI_AUTHORIZATION } from '#lib/kappa.server.js';
import prisma from '#lib/prisma.server.js';
import { getType } from './limits';

const RETRY_LIMITS_MS = 10_000;
/** Unknown files are read from storage before the answer. */
const LIST_TIMEOUT_MS = 120_000;

/**
 * @param {string} path
 * @param {object} body
 * @param {number} [timeout]
 * @returns {Promise<{ status: number, data: any }>}
 */
const post = async (path, body, timeout = 30_000) => {
	const res = await fetch(`${ACCOUNT_URL}/api/files/${path}`, {
		method: 'POST',
		headers: {
			Accept: 'application/json',
			'Content-Type': 'application/json',
			Authorization: WIKI_AUTHORIZATION,
		},
		body: JSON.stringify(body),
		signal: AbortSignal.timeout(timeout),
	});

	if (!res.ok && ![404, 409, 422].includes(res.status)) {
		throw new Error(`Request to files/${path} failed: ${res.status} ${await res.text()}`);
	}

	return { status: res.status, data: await res.json() };
};

/** @param {string} userId */
const getKappaId = async (userId) => {
	const account = await prisma.account.findFirst({
		where: { userId, provider: 'kappa' },
		select: { providerAccountId: true },
	});

	return account?.providerAccountId ?? null;
};

/**
 * https://github.com/Remahy/kappawiki/blob/main/docs/FILES_API.md
 * @returns {import('./storage.server').FileStorage}
 */
export const createKappaStorage = () => {
	/** @type {import('./limits').UploadLimits | null} */
	let limits = null;

	const readLimits = async (isRetry = false) => {
		try {
			const res = await fetch(`${ACCOUNT_URL}/api/files/limits`, {
				headers: { Accept: 'application/json' },
				signal: AbortSignal.timeout(8000),
			});

			if (!res.ok) {
				throw new Error(`${res.status} ${await res.text()}`);
			}

			limits = await res.json();
			console.log('File uploads are on.');
		} catch (err) {
			if (!isRetry) {
				console.warn('File uploads are off until the upload limits can be loaded.', err);
			}

			setTimeout(readLimits, RETRY_LIMITS_MS, true).unref();
		}
	};

	if (!building) {
		readLimits();
	}

	/**
	 * @param {any} file
	 * @returns {import('./checkFile.server').FileInfo | null}
	 */
	const getInfo = ({ contentType, width, height, detection }) => {
		const type = getType(limits, contentType);

		return type
			? {
					type,
					contentType,
					metadata: {
						mimetype: JSON.stringify(detection),
						...(width && { dimensions: JSON.stringify({ width, height }) }),
					},
				}
			: null;
	};

	return {
		getLimits: () => limits,

		check: async ({ hash, contentLength, fileSnippet }, isModerator) => {
			const { status, data } = await post('check', {
				hash,
				size: contentLength,
				start: fileSnippet,
				isModerator,
			});

			if (status !== 200) {
				return { error: data.message };
			}

			const info = getInfo(data);

			return info ? { ...info, isStored: data.isStored } : { error: 'Unsupported file type.' };
		},

		getUpload: async (file, { contentId, userId, isModerator }) => {
			const { status, data } = await post('claim', {
				hash: file.hash,
				size: file.contentLength,
				start: file.fileSnippet,
				isModerator,
				contentId,
				name: file.name || 'Uploaded file',
				uploaderId: await getKappaId(userId),
				authorId: userId,
			});

			if (status !== 200) {
				throw new ErrorWithCode(data.message);
			}

			return { upload: data.upload, isNSFW: data.isNSFW };
		},

		confirm: async ({ hash }) => {
			const { status, data } = await post('confirm', { hash });

			if (status === 422) {
				return { type: 'refused', message: data.message };
			}

			return { type: status === 200 ? 'ok' : 'missing' };
		},

		add: async ({ hash, contentId, userId }) => {
			const { status, data } = await post(
				'add',
				{ hash, contentId, uploaderId: await getKappaId(userId), authorId: userId },
				8000
			);
			const info = status === 200 ? getInfo(data) : null;

			return info && { ...info, name: data.name, contentLength: data.size, isNSFW: data.isNSFW };
		},

		search: async (search) => {
			const { data } = await post('search', search, 8000);

			return {
				files: data.files.map((/** @type {any} */ file) => ({
					hash: file.hash,
					name: file.name,
					type: getType(limits, file.contentType),
					contentType: file.contentType,
					isNSFW: file.isNSFW,
					createdAt: file.createdAt,
					wikis: file.wikis.map((/** @type {{ name: string }} */ { name }) => name),
				})),
				next: data.next,
			};
		},

		saveList: async (batches) => {
			let startedAt = null;
			let total = 0;
			let missing = 0;
			const blocked = [];

			for await (const files of batches) {
				const { data } = await post('list', { startedAt, files }, LIST_TIMEOUT_MS);

				startedAt = data.startedAt;
				total += files.length - data.missing.length;
				missing += data.missing.length - data.blocked.length;
				blocked.push(...data.blocked);
			}

			const { status, data } = await post('list/finish', { startedAt, total });

			if (status !== 200) {
				throw new Error(`Could not finish the list of files: ${data.message}`);
			}

			console.log(`Sent the list of ${total} files.`);

			if (missing) {
				console.warn(`Files of this wiki that are missing from storage: ${missing}.`);
			}

			return blocked;
		},

		// Only from this wiki's files.
		delete: async (hash) => {
			await post('release', { hash });
		},

		// KappaWiki does it when it deletes the file.
		clearCache: null,
	};
};
