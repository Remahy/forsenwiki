import { expect, test } from 'vitest';

import { formatMaxBytes, getAcceptedFiles, getFileType, getMaxBytes, getType } from './limits';
import { LIMITS } from './limits.server';

test('a type is only known if it can be uploaded', () => {
	expect(getType(LIMITS, 'image/png')).toBe('image');
	expect(getType(LIMITS, 'text/vtt')).toBe('document');
	expect(getType(LIMITS, 'image/avif')).toBeUndefined();
	expect(getType(LIMITS, '')).toBeUndefined();
	expect(getType(null, 'image/png')).toBeUndefined();
});

test('documents are recognized by their extension if the browser does not know their type', () => {
	expect(getFileType(LIMITS, { name: 'Notes.MD', type: '' })).toBe('document');
	expect(getFileType(LIMITS, { name: 'votes.csv', type: 'application/vnd.ms-excel' })).toBe(
		'document'
	);
	expect(getFileType(LIMITS, { name: 'forsen.csv', type: 'image/png' })).toBe('image');
	expect(getFileType(LIMITS, { name: 'forsen.exe', type: '' })).toBeUndefined();
	expect(getAcceptedFiles(LIMITS)).toMatch(/^image\/gif, .*, \.vtt, /);
});

test('moderators can upload larger files of every type', () => {
	expect(formatMaxBytes(getMaxBytes(LIMITS, 'image', false))).toBe('25 MiB');
	expect(formatMaxBytes(getMaxBytes(LIMITS, 'video', false))).toBe('1 GiB');
	expect(formatMaxBytes(getMaxBytes(LIMITS, 'image', true))).toBe('5 GiB');
});
