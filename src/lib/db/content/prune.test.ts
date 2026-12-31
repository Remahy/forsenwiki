import { beforeEach, expect, test, vi } from 'vitest';

import { checkUpload } from '#lib/s3/checkUpload.server.js';
import { removeBlockedFiles } from '#lib/db/blockedFile/remove.js';
import { pruneUnuploadedContent, startContentPruning } from './prune';

type Row = {
	id: string;
	hash: string;
	type: string | null;
	createdTimestamp: Date;
	activities: number;
	usages: number;
};

type Where = {
	createdTimestamp: { lt: Date };
	activities: { none: object };
	usedIn: { none: object };
	OR: Array<{ type: null } | { type: { not: string } }>;
	id?: { in: string[] };
};

const rows = vi.hoisted(() => new Map<string, Row>());

vi.mock('#lib/prisma.server.js', () => {
	const matches = (row: Row, where: Where) =>
		row.createdTimestamp < where.createdTimestamp.lt &&
		row.activities === 0 &&
		row.usages === 0 &&
		where.OR.some((condition) =>
			condition.type === null ? row.type === null : row.type !== condition.type.not
		) &&
		(!where.id || where.id.in.includes(row.id));

	return {
		default: {
			content: {
				findMany: async ({ where }: { where: Where }) =>
					[...rows.values()].filter((row) => matches(row, where)),
				deleteMany: async ({ where }: { where: Where }) => {
					const deleted = [...rows.values()].filter((row) => matches(row, where));
					deleted.forEach(({ id }) => rows.delete(id));

					return { count: deleted.length };
				},
			},
		},
	};
});

const NOW = new Date('2026-11-21T12:00:00Z');
const A_DAY_AGO = new Date('2026-11-20T11:00:00Z');
const AN_HOUR_AGO = new Date('2026-11-21T11:00:00Z');

/** What the check of each file answers, or throws if storage can't be reached. */
const storage = vi.hoisted(() => new Map<string, 'ok' | 'missing' | 'refused' | Error>());

const saveList = vi.hoisted(() => vi.fn());

vi.mock('#lib/s3/storage.server.js', () => ({ storage: { saveList } }));
vi.mock('#lib/db/blockedFile/remove.js', () => ({ removeBlockedFiles: vi.fn() }));
vi.mock('#lib/db/uploadLink/prune.js', () => ({ pruneUploadLinks: vi.fn() }));
vi.mock('#lib/s3/checkUpload.server.js', () => ({
	checkUpload: vi.fn(async ({ id, hash }: { id: string; hash: string }) => {
		const answer = storage.get(hash);

		if (answer instanceof Error) {
			throw answer;
		}

		// Confirmed while the cleanup was checking storage.
		if (id === 'confirmed-meanwhile') {
			rows.get(id)!.activities = 1;
		}

		if (answer === 'refused') {
			rows.delete(id);
		}

		return { type: answer };
	}),
}));

const row = (
	id: string,
	storageAnswer: 'ok' | 'missing' | 'refused' | Error,
	overrides: Partial<Row> = {}
) => {
	const hash = `${id}-hash`;
	rows.set(id, {
		id,
		hash,
		type: 'image',
		createdTimestamp: A_DAY_AGO,
		activities: 0,
		usages: 0,
		...overrides,
	});
	storage.set(hash, storageAnswer);
};

beforeEach(() => {
	rows.clear();
	storage.clear();
	vi.mocked(checkUpload).mockClear();
	vi.spyOn(console, 'warn').mockImplementation(() => {});
});

test('uploads that never reached storage within a day are deleted', async () => {
	row('missing', 'missing');

	expect(await pruneUnuploadedContent(NOW)).toBe(1);
	expect(rows.has('missing')).toBe(false);
});

test('only a missing file deletes, a file in storage or a failed check keeps the row', async () => {
	row('in-storage', 'ok');
	row('unreachable', new Error('network'));

	expect(await pruneUnuploadedContent(NOW)).toBe(0);
	expect([...rows.keys()]).toEqual(['in-storage', 'unreachable']);
});

test('uploads still within their day, confirmed, used, or links are left alone', async () => {
	row('recent', 'missing', { createdTimestamp: AN_HOUR_AGO });
	row('confirmed', 'missing', { activities: 1 });
	row('used', 'missing', { usages: 1 });
	row('link', 'missing', { type: 'link' });

	expect(await pruneUnuploadedContent(NOW)).toBe(0);
	expect(rows.size).toBe(4);
	expect(checkUpload).not.toHaveBeenCalled();
});

test('an upload confirmed while storage was being checked is kept', async () => {
	row('confirmed-meanwhile', 'missing');

	expect(await pruneUnuploadedContent(NOW)).toBe(0);
	expect(rows.has('confirmed-meanwhile')).toBe(true);
});

test('a file that was refused is counted as deleted', async () => {
	row('refused', 'refused');
	row('missing', 'missing');

	expect(await pruneUnuploadedContent(NOW)).toBe(2);
	expect(rows.size).toBe(0);
});

test('the list of files is sent before the cleanup, and tried again after an hour', async () => {
	vi.useFakeTimers({ now: NOW });
	vi.spyOn(console, 'error').mockImplementation(() => {});
	vi.spyOn(console, 'log').mockImplementation(() => {});
	row('missing', 'missing');
	const blocked = [{ hash: 'blocked', reason: 'Spam' }];
	saveList.mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce(blocked);

	startContentPruning();
	await vi.advanceTimersByTimeAsync(59 * 60 * 1000);
	expect(saveList).toHaveBeenCalledOnce();
	expect(rows.has('missing')).toBe(true);

	await vi.advanceTimersByTimeAsync(60 * 1000);
	expect(saveList).toHaveBeenCalledTimes(2);
	expect(rows.has('missing')).toBe(false);
	expect(removeBlockedFiles).toHaveBeenCalledExactlyOnceWith(blocked);

	await vi.advanceTimersByTimeAsync(23 * 60 * 60 * 1000);
	expect(saveList).toHaveBeenCalledTimes(2);
	await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
	expect(saveList).toHaveBeenCalledTimes(3);

	vi.useRealTimers();
});
