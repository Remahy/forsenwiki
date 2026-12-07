import { execFileSync } from 'node:child_process';

import { getFilenameErrors } from './filenames.js';

const files = execFileSync(
	'git',
	['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
	{
		encoding: 'utf8',
	}
)
	.split('\0')
	.filter(Boolean);

const errors = getFilenameErrors(files);

if (errors.length) {
	console.error(errors.join('\n'));
	process.exit(1);
}
