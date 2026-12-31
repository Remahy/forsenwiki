import { beforeEach, expect, test, vi } from 'vitest';

import { getFileBatches } from './list';

type Row = {
	id: string;
	hash: string;
	name: string;
	createdTimestamp: Date;
	description: { outRelations: object[] } | null;
	author: { accounts: { providerAccountId: string }[] };
	authorId: string;
};

const rows = vi.hoisted(() => [] as Row[]);

vi.mock('#lib/prisma.server.js', () => ({
	default: {
		content: {
			findMany: async ({ where, take }: { where: { id: { gt: string } }; take: number }) =>
				rows.filter(({ id }) => id > where.id.gt).slice(0, take),
		},
	},
}));

const CREATED = new Date('2026-03-24T10:00:00.000Z');

const addRow = (index: number, row: Partial<Row> = {}) =>
	rows.push({
		id: String(index).padStart(4, '0'),
		hash: index.toString(16).padStart(64, '0'),
		name: `File ${index}`,
		createdTimestamp: CREATED,
		description: null,
		author: { accounts: [] },
		authorId: 'author',
		...row,
	});

const getBatches = async () => {
	const batches = [];

	for await (const batch of getFileBatches()) {
		batches.push(batch);
	}

	return batches;
};

beforeEach(() => {
	rows.length = 0;
});

test('all files are listed, at most 100 at a time', async () => {
	for (let index = 0; index < 250; index++) {
		addRow(index);
	}

	const batches = await getBatches();

	expect(batches.map(({ length }) => length)).toEqual([100, 100, 50]);
	expect(new Set(batches.flat().map(({ contentId }) => contentId)).size).toBe(250);
});

test('a wiki without files has one empty batch', async () => {
	expect(await getBatches()).toEqual([[]]);
});

test('external links are left out, and a name is never empty', async () => {
	addRow(0, { hash: 'link:abc' });
	addRow(1, {
		name: '',
		description: { outRelations: [{ toPostId: 'nsfw' }] },
		author: { accounts: [{ providerAccountId: 'kappa-user' }] },
	});
	addRow(2, { description: { outRelations: [] } });

	const [files] = await getBatches();

	expect(files).toEqual([
		{
			hash: rows[1].hash,
			contentId: '0001',
			name: 'Uploaded file',
			isNSFW: true,
			uploaderId: 'kappa-user',
			authorId: 'author',
			createdAt: CREATED,
		},
		expect.objectContaining({
			contentId: '0002',
			isNSFW: false,
			uploaderId: null,
			authorId: 'author',
		}),
	]);
});
