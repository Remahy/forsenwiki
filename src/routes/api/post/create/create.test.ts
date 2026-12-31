import { beforeEach, expect, test, vi } from 'vitest';
import { base64ToUint8Array, uint8ArrayToBase64 } from 'uint8array-extras';

import { createPost } from '#lib/db/post/create.js';
import { seedState } from '#lib/y/headless.js';
import { getLayout, stored as layout3 } from '#lib/y/layout.fixtures.ts';
import { $write, config, read } from '#lib/yjs/legacy.fixtures.ts';
import { POST } from './+server';

vi.mock('#lib/db/post/read.js', () => ({
	readYPostByTitle: vi.fn(async () => null),
	readMissingYPostIds: vi.fn(async () => []),
}));
vi.mock('#lib/db/post/create.js', () => ({
	createPost: vi.fn(async () => ({ id: 'post', postUpdate: { id: 'post-update' } })),
}));
vi.mock('#lib/db/content/add.js', () => ({ getAddedFiles: vi.fn(async () => []) }));
vi.mock('#lib/db/activity/emit.js', () => ({ emitActivity: vi.fn() }));
vi.mock('#lib/db/post/html.js', () => ({ upsertHTML: vi.fn() }));
vi.mock('#lib/worker/toHTML/index.js', () => ({
	default: vi.fn(async () => ({ html: '', text: '' })),
}));
vi.mock('#lib/s3/validateUploads.server.js', () => ({
	validateUploads: vi.fn(async () => []),
	pruneFailedUploads: vi.fn(),
}));
vi.mock('#lib/components/editor/validations/index.server.js', () => ({
	serverRunValidations: vi.fn(),
}));

const submit = (update: Uint8Array) =>
	POST({
		request: new Request('http://localhost/api/post/create', {
			method: 'POST',
			body: JSON.stringify({ title: 'Article', content: uint8ArrayToBase64(update) }),
		}),
		locals: {
			isBlocked: false,
			auth: async () => ({ user: { id: 'user', name: 'user' } }),
		},
	} as never);

const stored = () => {
	const [{ data }] = vi.mocked(createPost).mock.calls[0];

	return base64ToUint8Array(data.content);
};

beforeEach(() => {
	vi.mocked(createPost).mockClear();
});

test('an article from the @lexical/y editor is stored', async () => {
	const response = await submit(seedState(config(), $write('typed now')));

	expect(response.status).toBe(200);
	expect(read(stored())).toEqual(['typed now']);
});

test('an article from a tab on an older layout is stored on the current one', async () => {
	const response = await submit(layout3);

	expect(response.status).toBe(200);
	expect(getLayout(stored())).toBeNull();
	expect(read(stored())).toEqual(read(layout3));
});
