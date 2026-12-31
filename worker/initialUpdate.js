import { handleJobs } from './handleJobs.js';

import { $createTextNode, $getRoot, $createParagraphNode } from 'lexical';
import { $createHeadingNode } from '@lexical/rich-text';
import { uint8ArrayToBase64 } from 'uint8array-extras';

import { seedState } from '#lib/y/headless.js';
import { articleExtension } from '#lib/components/editor/config/article.js';
import { EDITOR_IS_READONLY, Y_POST_TYPES } from '#lib/constants/constants.js';
import { STREAMER_NAME } from '#lib/environment/wiki.js';

const $buildArticle = () => {
	$getRoot().append($createParagraphNode().append($createTextNode(STREAMER_NAME)));
};

const $buildContentDescription = () => {
	$getRoot().append(
		$createParagraphNode(),
		$createHeadingNode('h2').append($createTextNode('Sources')),
		$createParagraphNode()
	);
};

/**
 * @param {{ type?: import('#lib/constants/constants.js').Y_POST_TYPES_VALUES }} [data]
 * @returns {string}
 */
export const initialUpdateWorker = ({ type } = {}) => {
	const seed = seedState(
		articleExtension(null, EDITOR_IS_READONLY, null),
		type === Y_POST_TYPES.CONTENT ? $buildContentDescription : $buildArticle
	);

	return uint8ArrayToBase64(seed);
};

handleJobs(initialUpdateWorker);
