import { building } from '$app/environment';
import { ErrorWithCode } from '$lib/errors/ErrorWithCode';
import { ACCOUNT_URL, WIKI_AUTHORIZATION } from '$lib/kappa.server';
import prisma from '$lib/prisma.server';
import { getType } from './limits';

const RETRY_LIMITS_MS = 10_000;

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
		throw new Error(`Could not ${path} a file: ${res.status} ${await res.text()}`);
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
				{ hash, contentId, uploaderId: await getKappaId(userId) },
				8000
			);
			const info = status === 200 ? getInfo(data) : null;

			return info && { ...info, name: data.name, contentLength: data.size, isNSFW: data.isNSFW };
		},

		// Only from this wiki's files.
		delete: async (hash) => {
			await post('release', { hash });
		},
	};
};
