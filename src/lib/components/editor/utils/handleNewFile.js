import { getContentByHash } from '$lib/api/content';
import { FileErrorCodes } from '$lib/constants/fileErrorCodes';
import { STATIC_DOMAIN } from '$lib/environment/environment';
import { ErrorWithCode } from '$lib/errors/ErrorWithCode';
import { formatMaxBytes, getMaxBytes, getType } from '$lib/s3/limits';
import { getPageLimits } from '$lib/s3/pageLimits';
import { calculateChecksumSha256 } from '$lib/utils/sha256';

/**
 * @param {File} file
 * @param {boolean} [isModerator]
 */
export const checkFile = async (file, isModerator = false) => {
	if (!file?.size) {
		const error = new ErrorWithCode('No file size?');
		error.code = FileErrorCodes.NO_FILE_SIZE;
		throw error;
	}

	const limits = getPageLimits();
	const type = getType(limits, file.type);

	if (!type) {
		const error = new ErrorWithCode('Unsupported file type.');
		error.code = FileErrorCodes.GENERIC;
		throw error;
	}

	const name = file.name || 'Uploaded file';

	const size = file.size;

	const maxBytes = getMaxBytes(limits, type, isModerator);
	if (size > maxBytes) {
		const error = new ErrorWithCode(
			`File size too large! Max is ${formatMaxBytes(maxBytes)}. Uploaded file size: ~${(size / 1_048_576).toFixed(2)} MiB.`
		);
		error.code = FileErrorCodes.TOO_LARGE;
		throw error;
	}

	const hash = await calculateChecksumSha256(file);
	const res = await getContentByHash(hash);

	const fileReader = new FileReader();
	fileReader.readAsDataURL(file);

	return { file, name, hash, res, size, fileReader };
};

/**
 * @param {File} f
 * @param {boolean} [isModerator]
 * @returns {Promise<{ linkType: 'external' | 'internal', src: string, file?: File, name: string, hash: string }>}
 * @throws {ErrorWithCode}
 */
export const handleNewFile = async (f, isModerator = false) => {
	const { file, hash, name, res } = await checkFile(f, isModerator);

	if (res.status === 200) {
		const content = await res.json();
		// Take me to "Browse" and search for content.name
		return {
			linkType: 'internal',
			src: `${STATIC_DOMAIN}/${hash}`,
			name: content.name,
			hash,
		};
	}

	return {
		linkType: 'external',
		hash,
		src: hash,
		name,
		file,
	};
};
