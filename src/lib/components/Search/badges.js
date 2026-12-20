import { AudioLinesIcon, FileTextIcon, ImageIcon, LinkIcon, VideoIcon } from '@lucide/svelte';

export const SEARCH_TYPE_BADGES = {
	article: { label: 'Article', color: 'bg-black/10 dark:bg-black' },
	content: { label: 'Content', color: 'bg-violet-500/25' },
	description: { label: 'Description', color: 'bg-violet-500/10' },
};

export const NSFW_BADGE = { label: 'NSFW', color: 'bg-red-500/25' };

/** @satisfies {Record<keyof typeof import('$lib/s3/limits').mimetypes | typeof import('$lib/constants/content').LINK_CONTENT_TYPE, { label: string, icon: typeof ImageIcon }>} */
export const CONTENT_TYPE_BADGES = {
	image: { label: 'Image', icon: ImageIcon },
	video: { label: 'Video', icon: VideoIcon },
	audio: { label: 'Audio', icon: AudioLinesIcon },
	document: { label: 'Document', icon: FileTextIcon },
	link: { label: 'Link', icon: LinkIcon },
};
