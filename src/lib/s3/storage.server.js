import { env } from '$env/dynamic/private';
import { invalidateFileCache } from '$lib/cloudflare.server';
import { ACCOUNT_URL } from '$lib/kappa.server';
import { createKappaStorage } from './kappaStorage.server';

/**
 * @typedef {import('./checkFile.server').FileInfo & { name: string, contentLength: number, isNSFW: boolean }} OtherWikiFile
 * @typedef {{ hash: string, contentId: string, name: string, isNSFW: boolean, uploaderId: string | null, authorId: string, createdAt: Date }} ListedFile
 * @typedef {{ hash: string, name: string, type?: import('./limits').MimetypeType, contentType: string, isNSFW: boolean, createdAt: string, wikis: string[] }} FoundFile
 *
 * @typedef {object} FileStorage
 * @property {() => import('./limits').UploadLimits | null} getLimits Null while uploads are off.
 * @property {(file: FileUpload, isModerator: boolean) => Promise<import('./checkFile.server').FileInfo & { isStored: boolean } | { error: string }>} check Whether a file can be uploaded, or is already there.
 * @property {(file: FileUpload & import('./checkFile.server').FileInfo, claim: { contentId: string, userId: string, isModerator: boolean }) => Promise<{ upload: { url: string, headers: Record<string, string> } | null, isNSFW: boolean }>} getUpload No `upload` if the file is already there. `isNSFW` if another wiki marked it.
 * @property {(file: { hash: string, contentType: string | null }) => Promise<{ type: 'ok' | 'missing' | 'refused', message?: string }>} confirm Checks a file after the upload.
 * @property {(file: { hash: string, contentId: string, userId: string }) => Promise<OtherWikiFile | null>} add Adds a file that another wiki has. Null if none has it.
 * @property {((search: { query: string, types: import('./limits').MimetypeType[], order: 'newest' | 'oldest', after: string | null }) => Promise<{ files: FoundFile[], next: string | null }>) | null} search Finds files that only other wikis have. Null if storage only has this wiki's files.
 * @property {((batches: AsyncIterable<ListedFile[]>) => Promise<{ hash: string, reason: string }[]>) | null} saveList Replaces what is known about this wiki's files, and answers which ones are blocked. Null if storage has no list.
 * @property {(hash: string) => Promise<void>} delete
 * @property {((hash: string) => Promise<void>) | null} clearCache Removes Cloudflare's copies of a deleted file. Null if other wikis can still use the file.
 */

const {
	CLOUDFLARE_R2_ACCESS_KEY_ID: accessKeyId,
	CLOUDFLARE_R2_BUCKET_NAME: bucket,
	CLOUDFLARE_R2_ENDPOINT: endpoint,
	CLOUDFLARE_R2_SECRET_ACCESS_KEY: secretAccessKey,
} = env;

/** @returns {Promise<FileStorage | null>} */
const getStorage = async () => {
	if (endpoint && accessKeyId && secretAccessKey && bucket) {
		// Comes with Magika.
		const { createBucket } = await import('./bucket.server');

		return {
			...createBucket({ endpoint, accessKeyId, secretAccessKey, bucket }),
			clearCache: invalidateFileCache,
		};
	}

	return ACCOUNT_URL ? createKappaStorage() : null;
};

/** Null if file storage isn't set up. */
export const storage = await getStorage();
