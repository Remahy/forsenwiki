import { expect, test } from 'vitest';
import { subHours, subMinutes } from 'date-fns';

import { getUploadLimitError } from './limits';

const NOW = new Date('2026-12-27T12:00:00Z');
const GIB = 1024 ** 3;
const LIMITS = { filesPerHour: 100, bytesPerDay: 5 * GIB };

const link = (hash: string, createdTimestamp: Date, size = 1) => ({ hash, size, createdTimestamp });

const links = (count: number, createdTimestamp = subMinutes(NOW, 10)) =>
	Array.from({ length: count }, (_, index) => link(`old-${index}`, createdTimestamp));

const files = (count: number, size = 1) =>
	Array.from({ length: count }, (_, index) => ({ hash: `new-${index}`, size }));

const getError = (...[used, asked]: [ReturnType<typeof links>, ReturnType<typeof files>]) =>
	getUploadLimitError(used, asked, LIMITS, NOW);

test('the 100th file in an hour is allowed, the 101st is not', () => {
	expect(getError(links(99), files(1))).toBeNull();
	expect(getError(links(100), files(1))).toBe(
		'You can upload 100 files per hour and have 0 left, but this is 1 file. Try again in 50 minutes.'
	);
});

test('the wait is until enough links are an hour old', () => {
	const used = [...links(2, subMinutes(NOW, 50)), ...links(96, subMinutes(NOW, 20))];

	expect(getError(used, files(4))).toContain('have 2 left, but this is 4 files');
	expect(getError(used, files(4))).toContain('Try again in 10 minutes.');
	expect(getError(used, files(5))).toContain('Try again in 40 minutes.');
});

test('links older than an hour only count towards the size', () => {
	expect(getError(links(100, subMinutes(NOW, 61)), files(100))).toBeNull();
});

test('more files than fit in an hour never fit', () => {
	expect(getError([], files(101))).toBe(
		'You can upload 100 files per hour, but this is 101 files. Upload fewer at once.'
	);
});

test('5 GiB in a day is allowed, a byte more is not', () => {
	const used = [link('a', subHours(NOW, 20), 2 * GIB), link('b', subHours(NOW, 2), 2 * GIB)];

	expect(getError(used, files(1, GIB))).toBeNull();
	expect(getError(used, files(1, GIB + 1))).toBe(
		'You can upload 5 GiB per day and have 1 GiB left, but this is 1.01 GiB. Try again in 4 hours.'
	);
});

test('more than fits in a day never fits', () => {
	expect(getError([], files(6, GIB))).toBe(
		'You can upload 5 GiB per day, but this is 6 GiB. Upload less at once.'
	);
});

test('trying the same large file again counts once', () => {
	const size = 4 * GIB;
	const tries = [3, 2, 1].map((hours) => link('video', subHours(NOW, hours), size));

	expect(getError(tries, [{ hash: 'video', size }])).toBeNull();
	expect(getError(tries, files(1, GIB))).toBeNull();
	// It counts until its last try is a day old.
	expect(getError(tries, files(1, 2 * GIB))).toContain('Try again in 23 hours.');
});

test('a file that was already stored counts as a file, but not towards the size', () => {
	const used = [link('video', subHours(NOW, 3), 4 * GIB), link('video', subHours(NOW, 1), 0)];

	expect(getError([link('big', subHours(NOW, 3), 6 * GIB)], files(1, 0))).toBeNull();
	expect(getError(links(100), files(1, 0))).toContain('100 files per hour');
	// Adding it again doesn't undo its upload.
	expect(getError(used, files(1, 2 * GIB))).toContain('have 1 GiB left');
	expect(getError(used, [{ hash: 'video', size: 0 }, ...files(1, 2 * GIB)])).toContain(
		'have 1 GiB left'
	);
});
