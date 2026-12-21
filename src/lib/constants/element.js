const ALIGNMENT = Object.freeze({
	left: 'Align left',
	center: 'Align center',
	right: 'Align right',
	justify: 'Justify',
});

const insertableTypeLabels = {
	paragraph: 'Paragraph',
	quote: 'Quote',
	h1: 'Heading 1',
	h2: 'Heading 2',
	h3: 'Heading 3',
	h4: 'Heading 4',
	h5: 'Heading 5',
	bullet: 'Bulleted list',
	number: 'Numbered list',
};

const TYPES = Object.freeze(insertableTypeLabels);

export const ELEMENT_CONSTANTS = {
	ALIGNMENT,
	TYPES,
};

export const blockTypeLabels = {
	default: 'Unknown',
	...insertableTypeLabels,
	mixed: 'Mixed',
	listitem: 'List item',
	tablerow: 'Row',
	tablecell: 'Cell',
	'a-table': 'Table',
	videoembed: 'Video / Audio',
	image: 'Image',
	'float-block': 'Float block',
	'a-link': 'Link',
	gallery: 'Gallery',
	linebreak: '',

	// These are still "videoembed".
	video: 'Video',
	audio: 'Audio',
	youtube: 'YouTube',
	twitch: 'Twitch',
};
