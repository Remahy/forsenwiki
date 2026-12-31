import { beforeEach, expect, test, vi } from 'vitest';
import { subMinutes } from 'date-fns';

import { _validateContent } from './+server';

type Row = { hash: string; authorId: string; createdTimestamp: Date; isFinished: boolean };

const rows = vi.hoisted(() => [] as Row[]);
const findMany = vi.hoisted(() =>
	vi.fn(async ({ where }: { where: { hash: { in: string[] }; activities?: object } }) =>
		rows.filter(
			({ hash, isFinished }) => where.hash.in.includes(hash) && !(where.activities && isFinished)
		)
	)
);

const blockedFiles = vi.hoisted(() => [] as { hash: string; reason: string }[]);

vi.mock('#lib/prisma.server.js', () => ({
	default: { content: { findMany }, blockedFile: { findMany: async () => blockedFiles } },
}));
vi.mock('$app/env/private', async (importOriginal) => ({
	...(await importOriginal<object>()),
	CLOUDFLARE_R2_ACCESS_KEY_ID: 'key',
	CLOUDFLARE_R2_SECRET_ACCESS_KEY: 'secret',
	CLOUDFLARE_R2_ENDPOINT: 'https://account.r2.cloudflarestorage.com',
	CLOUDFLARE_R2_BUCKET_NAME: 'usercontent',
}));

const file = (hash: string) => ({
	name: 'forsen.png',
	contentLength: 1,
	fileSnippet: 'AA==',
	hash,
});

test('only lowercase hex SHA-256 hashes are uploads, so a link hash cannot be claimed', async () => {
	const hex = 'a'.repeat(64);

	const { status, errors } = await _validateContent(
		[file(`link:${hex}`), file(hex.toUpperCase()), file('a'.repeat(63))],
		false,
		'user'
	);

	expect(status).toBe(400);
	expect(errors.map(({ index }) => index)).toEqual([0, 1, 2]);
	expect(findMany).not.toHaveBeenCalled();
});

/** Recognised as an image from its first bytes. */
const PNG =
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

const HASH = 'a'.repeat(64);

const validate = (row: Partial<Row>) => {
	rows.push({
		hash: HASH,
		authorId: 'user',
		createdTimestamp: new Date(),
		isFinished: false,
		...row,
	});

	return _validateContent([{ ...file(HASH), fileSnippet: PNG }], false, 'user');
};

beforeEach(() => {
	rows.length = 0;
	blockedFiles.length = 0;
});

test('a file that was uploaded before is skipped', async () => {
	expect(await validate({ isFinished: true })).toEqual({ status: 200, errors: [], files: [] });
});

test('a blocked file is refused with the reason, also if it was uploaded before', async () => {
	blockedFiles.push({ hash: HASH, reason: 'Spam' });

	expect(await validate({ isFinished: true })).toEqual({
		status: 400,
		errors: [{ index: 0, message: 'This file is blocked. Reason: Spam' }],
	});
});

test('an unfinished upload can be tried again by its author right away', async () => {
	const { status, files } = await validate({});

	expect(status).toBe(200);
	expect(files).toEqual([expect.objectContaining({ hash: HASH, unfinished: rows[0] })]);
});

test('an unfinished upload of someone else is open once its link has expired', async () => {
	const early = await validate({
		authorId: 'other',
		createdTimestamp: subMinutes(new Date(), 48),
	});

	expect(early.status).toBe(400);
	expect(early.errors).toEqual([
		{
			index: 0,
			message: 'Someone else is uploading "forsen.png". Try again in 12 minutes.',
		},
	]);

	rows.length = 0;

	const late = await validate({ authorId: 'other', createdTimestamp: subMinutes(new Date(), 60) });

	expect(late.status).toBe(200);
	expect(late.files).toHaveLength(1);
});

test('what only the server can know is not taken from the browser', async () => {
	const { files } = await _validateContent(
		[
			{
				...file(HASH),
				fileSnippet: PNG,
				unfinished: { id: 'someone-elses' },
				isStored: true,
			} as never,
		],
		false,
		'user'
	);

	expect(files).toEqual([expect.objectContaining({ unfinished: null, isStored: false })]);
});
