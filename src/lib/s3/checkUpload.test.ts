// @vitest-environment node
// jsdom has its own Uint8Array, which file-type refuses.
import { beforeEach, expect, test, vi } from 'vitest';
import { uint8ArrayToBase64 } from 'uint8array-extras';

import { _validateContent } from '../../routes/api/content/validate/+server';
import { checkUpload } from './checkUpload.server';
import { validateUploads } from './validateUploads.server';

type StoredFile = { contentType: string; start: Uint8Array };

const state = vi.hoisted(() => ({
	rows: new Set<string>(),
	files: new Map<string, { contentType: string; start: Uint8Array }>(),
	isStorageDown: false,
}));

vi.mock('$lib/prisma.server', () => {
	const content = {
		findMany: async ({ where }: { where: { hash: { in: string[] } } }) =>
			[...state.rows]
				.filter((hash) => where.hash.in.includes(hash))
				.map((hash) => ({ id: hash, hash, contentType: 'image/png' })),
		deleteMany: async ({ where }: { where: { id: string } }) => ({
			count: Number(state.rows.delete(where.id)),
		}),
	};

	return {
		default: {
			content,
			blockedFile: {
				findMany: async ({ where }: { where: { hash: { in: string[] } } }) =>
					where.hash.in
						.filter((hash) => hash === 'blocked')
						.map((hash) => ({ hash, reason: 'Spam' })),
			},
			$transaction: async (run: (tx: object) => Promise<unknown>) => {
				const before = [...state.rows];

				try {
					return await run({ content });
				} catch (err) {
					state.rows = new Set(before);
					throw err;
				}
			},
		},
	};
});
vi.mock('$env/dynamic/private', () => ({
	env: {
		CLOUDFLARE_R2_ACCESS_KEY_ID: 'key',
		CLOUDFLARE_R2_SECRET_ACCESS_KEY: 'secret',
		CLOUDFLARE_R2_ENDPOINT: 'https://account.r2.cloudflarestorage.com',
		CLOUDFLARE_R2_BUCKET_NAME: 'usercontent',
	},
}));
vi.mock('@aws-sdk/client-s3', async (importOriginal) => {
	const original = await importOriginal<typeof import('@aws-sdk/client-s3')>();

	class S3Client {
		async send(command: { input: { Key: string } }) {
			const { Key } = command.input;

			if (command instanceof original.DeleteObjectCommand) {
				if (state.isStorageDown) {
					throw new Error('storage is down');
				}

				state.files.delete(Key);
				return {};
			}

			const file = state.files.get(Key);

			if (!file) {
				throw Object.assign(new Error(), { name: 'NoSuchKey' });
			}

			return { ContentType: file.contentType, Body: { transformToByteArray: () => file.start } };
		}
	}

	return { ...original, S3Client };
});

// Loads its model from the internet.
vi.mock('magika/node', () => ({
	MagikaNode: class {
		static async create() {
			return {
				identifyBytes: async () => ({
					status: 'ok',
					prediction: { score: 1, output: { label: 'html', is_text: true } },
				}),
			};
		}
	},
}));

const png = (width: number, height: number) => {
	const bytes = Buffer.from(
		'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
		'base64'
	);
	bytes.writeUInt32BE(width, 16);
	bytes.writeUInt32BE(height, 20);

	return new Uint8Array(bytes);
};

const PAGE = new TextEncoder().encode(
	'<!DOCTYPE html><html><head><title>Login</title></head><body><script>alert(1)</script></body></html>'
);

const store = (hash: string, file: StoredFile) => {
	state.rows.add(hash);
	state.files.set(hash, file);

	return { id: hash, hash, contentType: 'image/png' };
};

beforeEach(() => {
	state.rows = new Set();
	state.files = new Map();
	state.isStorageDown = false;
	vi.stubGlobal(
		'fetch',
		vi.fn(async () => ({ status: 200 }))
	);
});

test('a file that is what its uploader said is kept', async () => {
	const content = store('good', { contentType: 'image/png', start: png(100, 100) });

	expect(await checkUpload(content)).toEqual({ type: 'ok' });
	expect(state.rows.has('good')).toBe(true);
	expect(state.files.has('good')).toBe(true);
});

test('the start of a PNG sent along with a web page behind it is refused and deleted', async () => {
	const hash = 'a'.repeat(64);
	const announced = await _validateContent(
		[
			{
				name: 'forsen.png',
				mimetype: 'image/png',
				contentLength: PAGE.length,
				fileSnippet: uint8ArrayToBase64(png(100, 100)),
				hash,
			},
		],
		false,
		'user'
	);

	expect(announced.status).toBe(200);

	const content = store(hash, { contentType: 'image/png', start: PAGE });

	expect(await checkUpload(content)).toEqual({
		type: 'refused',
		message: 'Unsupported file type.',
	});
	expect(state.rows.size).toBe(0);
	expect(state.files.size).toBe(0);
});

test('a file stored as another type, or an image that is too large, is refused', async () => {
	const stored = store('stored', { contentType: 'text/html', start: png(100, 100) });
	const large = store('large', { contentType: 'image/png', start: png(20_000, 100) });

	expect(await checkUpload(stored)).toEqual({
		type: 'refused',
		message: 'The file was stored as text/html, not image/png.',
	});
	expect(await checkUpload(large)).toEqual({
		type: 'refused',
		message: 'The image is 20000x100. Max is 10000x10000.',
	});
	expect(state.files.size).toBe(0);
});

test('an image whose dimensions cannot be read is refused before the upload', async () => {
	const { status, errors } = await _validateContent(
		[
			{
				name: 'forsen.png',
				mimetype: 'image/png',
				contentLength: 5000,
				fileSnippet: uint8ArrayToBase64(png(0, 0)),
				hash: 'a'.repeat(64),
			},
		],
		false,
		'user'
	);

	expect(status).toBe(400);
	expect(errors).toEqual([{ index: 0, message: "Couldn't read the image's width and height." }]);
});

test('a refused file that cannot be deleted now keeps its row, so the cleanup finds it', async () => {
	const content = store('bad', { contentType: 'image/png', start: PAGE });
	state.isStorageDown = true;

	await expect(checkUpload(content)).rejects.toThrow('storage is down');
	expect(state.rows.has('bad')).toBe(true);
});

test('an article is told which new images are missing or refused, and why', async () => {
	store('good', { contentType: 'image/png', start: png(100, 100) });
	store('bad', { contentType: 'image/png', start: PAGE });
	state.rows.add('missing');

	const hashes = ['good', 'bad', 'missing', 'accepted-before', 'blocked'];

	expect(await validateUploads(hashes.map((hash, index) => ({ index, hash })))).toEqual([
		{ index: 1, hash: 'bad', message: 'Unsupported file type.' },
		{ index: 2, hash: 'missing', message: undefined },
		{ index: 4, hash: 'blocked', message: 'This file is blocked. Reason: Spam' },
	]);
	// Only what was accepted before is looked up through the CDN.
	expect(fetch).toHaveBeenCalledOnce();
});
