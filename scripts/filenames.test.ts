import { expect, test } from 'vitest';

import { getFilenameErrors } from './filenames.js';

test('accepts paths that differ by more than case', () => {
	expect(
		getFilenameErrors([
			'src/lib/components/Search/UploadContent.svelte',
			'src/lib/components/Search/UploadContentModal.svelte',
			'src/lib/components/Search/uploadContentState.svelte.js',
			'src/lib/components/Search/uploadContentState.svelte.test.ts',
			'src/routes/w/[title]/edit/+page.svelte',
			'src/routes/api/post/read/[title]/history/[toPostUpdateId]-[fromPostUpdateId]/+server.js',
			'.env.development.example',
		])
	).toEqual([]);
});

test('accepts a module next to a component of the same case', () => {
	expect(getFilenameErrors(['src/Foo.svelte', 'src/Foo.svelte.js'])).toEqual([]);
});

test('rejects files that differ only in case', () => {
	expect(getFilenameErrors(['src/readme.md', 'src/README.md'])).toEqual([
		'Names differ only in case, so they are one file on Windows: src/readme.md, src/README.md',
	]);
});

// Issue #261: on Windows, `import './uploadContent.svelte'` loaded the component.
test('rejects a module whose import path matches a component in another case', () => {
	expect(
		getFilenameErrors(['src/Search/UploadContent.svelte', 'src/Search/uploadContent.svelte.js'])
	).toEqual([
		'Names differ only in case, so they are one file on Windows: src/Search/UploadContent.svelte, src/Search/uploadContent.svelte (import of src/Search/uploadContent.svelte.js)',
	]);
});

test('rejects modules whose import paths differ only in case', () => {
	expect(getFilenameErrors(['src/utils.js', 'src/Utils.ts'])).toEqual([
		'Names differ only in case, so they are one file on Windows: src/utils (import of src/utils.js), src/Utils (import of src/Utils.ts)',
	]);
});

test('does not strip extensions Vite cannot leave out', () => {
	expect(getFilenameErrors(['src/Foo.svelte', 'src/foo.css'])).toEqual([]);
});

test('rejects folders that differ only in case', () => {
	expect(getFilenameErrors(['src/Search/a.js', 'src/search/b.js'])).toEqual([
		'Names differ only in case, so they are one file on Windows: src/Search/, src/search/',
	]);
});

test('rejects characters Windows does not allow', () => {
	expect(getFilenameErrors(['src/a:b.js', 'src/what?.md', 'src/back\\slash.js'])).toEqual([
		'src/a:b.js: "a:b.js" has a character Windows does not allow',
		'src/what?.md: "what?.md" has a character Windows does not allow',
		'src/back\\slash.js: "back\\slash.js" has a character Windows does not allow',
	]);
});

test('rejects names ending in a dot or space, in files and folders', () => {
	expect(getFilenameErrors(['src/trail.', 'src/space /a.js'])).toEqual([
		'src/trail.: "trail." ends with a dot or space, which Windows drops',
		'src/space /a.js: "space " ends with a dot or space, which Windows drops',
	]);
});

test('rejects reserved device names, with or without an extension', () => {
	expect(getFilenameErrors(['src/aux.js', 'src/NUL', 'src/com1.txt', 'lpt9/a.js'])).toEqual([
		'src/aux.js: "aux.js" is a reserved device name on Windows',
		'src/NUL: "NUL" is a reserved device name on Windows',
		'src/com1.txt: "com1.txt" is a reserved device name on Windows',
		'lpt9/a.js: "lpt9" is a reserved device name on Windows',
	]);
});

test('accepts names that only start like a reserved name', () => {
	expect(getFilenameErrors(['src/auxiliary.js', 'src/console.js', 'src/com0.js'])).toEqual([]);
});
