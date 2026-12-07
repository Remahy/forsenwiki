// Extensions Vite resolves when an import leaves them out.
const resolvedExtensionRE = /\.(mjs|js|mts|ts|jsx|tsx|json)$/;
const invalidCharacterRE = /[<>:"|?*\\]/;
const reservedNameRE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/**
 * @param {string[]} files
 * @returns {string[]}
 */
export function getFilenameErrors(files) {
	/** @type {Map<string, Map<string, string>>} */
	const pathsByLowercase = new Map();

	/**
	 * @param {string} path
	 * @param {string} [label]
	 */
	const addPath = (path, label = path) => {
		const key = path.toLowerCase();
		const paths = pathsByLowercase.get(key) ?? new Map();
		paths.set(path, label);
		pathsByLowercase.set(key, paths);
	};

	/** @type {string[]} */
	const errors = [];

	for (const file of files) {
		const segments = file.split('/');

		for (let i = 1; i < segments.length; i++) {
			addPath(segments.slice(0, i).join('/') + '/');
		}

		addPath(file);
		// `import './foo.svelte'` finds foo.svelte.js on Linux, but Foo.svelte on Windows.
		if (resolvedExtensionRE.test(file)) {
			const importPath = file.replace(resolvedExtensionRE, '');
			addPath(importPath, `${importPath} (import of ${file})`);
		}

		for (const segment of segments) {
			if (invalidCharacterRE.test(segment)) {
				errors.push(`${file}: "${segment}" has a character Windows does not allow`);
			}
			if (/[. ]$/.test(segment)) {
				errors.push(`${file}: "${segment}" ends with a dot or space, which Windows drops`);
			}
			if (reservedNameRE.test(segment.split('.')[0])) {
				errors.push(`${file}: "${segment}" is a reserved device name on Windows`);
			}
		}
	}

	for (const paths of pathsByLowercase.values()) {
		if (paths.size > 1) {
			errors.push(
				`Names differ only in case, so they are one file on Windows: ${[...paths.values()].join(', ')}`
			);
		}
	}

	return errors;
}
