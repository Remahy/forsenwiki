import { ErrorWithCode } from '$lib/errors/ErrorWithCode';
import { getImageCacheURL } from '$lib/utils/getImageCacheURL';
import { FileErrorCodes } from '$lib/constants/fileErrorCodes';
import { getPageLimits } from '$lib/s3/pageLimits';
import { checkFile } from './handleNewFile';

/**
 * @param {File} f
 * @param {boolean} [isModerator]
 * @returns {Promise<{ linkType: 'external' | 'internal', src: string, file?: File, name: string, width: number, height: number, hash: string }>}
 * @throws {ErrorWithCode}
 */
export const handleNewImage = async (f, isModerator = false) => {
	const { file, fileReader, hash, name, res } = await checkFile(f, isModerator);

	const { maxWidth, maxHeight } = getPageLimits().image;
	const img = new Image();

	return new Promise((resolve, reject) => {
		fileReader.addEventListener('load', () => {
			if (typeof fileReader.result === 'string') {
				img.src = fileReader.result;
			}
		});

		fileReader.addEventListener('error', () => {
			const error = new ErrorWithCode(fileReader.error?.message);
			error.code = FileErrorCodes.GENERIC;
			reject(error);
		});

		img.onload = async () => {
			if (res.status === 200) {
				const content = await res.json();
				// Take me to "Browse" and search for content.name
				resolve({
					linkType: 'internal',
					src: getImageCacheURL(hash).toString(),
					name: content.name,
					hash,
					width: img.width,
					height: img.height,
				});
				return;
			}

			if (img.width > maxWidth) {
				const error = new ErrorWithCode(
					`Width is too large. Max is ${maxWidth}x${maxHeight} (${maxWidth}). Uploaded width size: ${img.width}`
				);
				error.code = FileErrorCodes.DIMENSIONS_TOO_LARGE;
				reject(error);
				return;
			}

			if (img.height > maxHeight) {
				const error = new ErrorWithCode(
					`Height is too large. Max is ${maxWidth}x${maxHeight} (${maxHeight}). Uploaded height size: ${img.height}`
				);
				error.code = FileErrorCodes.DIMENSIONS_TOO_LARGE;
				reject(error);
				return;
			}

			resolve({
				linkType: 'external',
				file,
				name,
				src: img.src,
				hash,
				width: img.width,
				height: img.height,
			});
		};

		img.onerror = () => {
			const error = new ErrorWithCode('Image is invalid.');
			error.code = FileErrorCodes.INVALID_IMAGE;
			reject(error);
		};
	});
};
