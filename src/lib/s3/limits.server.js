// Also used by scripts/checkUploads.js outside Vite, so imports must be relative and have extensions.
import { IMAGE_MAX_HEIGHT, IMAGE_MAX_WIDTH } from '../constants/image.js';

const MIB = 1024 ** 2;
const GIB = 1024 ** 3;

export const LIMITS = {
	image: {
		// Cloudflare Images only supports (animated) AVIF for Enterprise.
		types: ['image/gif', 'image/jpeg', 'image/png', 'image/webp'],
		maxBytes: 25 * MIB,
		maxWidth: IMAGE_MAX_WIDTH,
		maxHeight: IMAGE_MAX_HEIGHT,
	},
	video: { types: ['video/mp4', 'video/webm'], maxBytes: GIB },
	audio: { types: ['audio/aac', 'audio/mpeg', 'audio/webm'], maxBytes: 25 * MIB },
	document: {
		types: [
			'text/plain',
			'text/csv',
			'text/markdown',
			'application/msword',
			'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
			'text/vtt',
		],
		maxBytes: 10 * MIB,
	},
	moderatorMaxBytes: 5 * GIB,
};
