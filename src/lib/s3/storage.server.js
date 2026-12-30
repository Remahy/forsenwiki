import { env } from '$env/dynamic/private';
import { createBucket } from './bucket.server';

/**
 * Where the wiki's files are. A file's name there is its hash.
 * @typedef {object} FileStorage
 * @property {() => import('./limits').UploadLimits | null} getLimits Null while uploads are off.
 * @property {(file: FileUpload, isModerator: boolean) => Promise<import('./checkFile.server').FileInfo | { error: string }>} check Whether a file can be uploaded.
 * @property {(file: FileUpload & import('./checkFile.server').FileInfo, claim: { contentId: string, userId: string, isModerator: boolean }) => Promise<{ url: string, headers: Record<string, string> } | null>} getUpload Null if the file is already there.
 * @property {(file: { hash: string, contentType: string | null }) => Promise<{ type: 'ok' | 'missing' | 'refused', message?: string }>} confirm Checks a file after the upload.
 * @property {(hash: string) => Promise<void>} delete
 */

const {
	CLOUDFLARE_R2_ACCESS_KEY_ID: accessKeyId,
	CLOUDFLARE_R2_BUCKET_NAME: bucket,
	CLOUDFLARE_R2_ENDPOINT: endpoint,
	CLOUDFLARE_R2_SECRET_ACCESS_KEY: secretAccessKey,
} = env;

/**
 * Null if file storage isn't set up.
 * @type {FileStorage | null}
 */
export const storage =
	endpoint && accessKeyId && secretAccessKey && bucket
		? createBucket({ endpoint, accessKeyId, secretAccessKey, bucket })
		: null;
