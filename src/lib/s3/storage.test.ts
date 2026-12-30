import { beforeEach, expect, test, vi } from 'vitest';

const env = vi.hoisted(() => ({}) as Record<string, string>);
vi.mock('$env/dynamic/private', () => ({ env }));
vi.mock('$lib/cloudflare.server', () => ({ invalidateFileCache: 'own cache' }));
vi.mock('./bucket.server', () => ({ createBucket: () => ({ name: 'own bucket' }) }));
vi.mock('./kappaStorage.server', () => ({
	createKappaStorage: () => ({ name: 'shared', clearCache: null }),
}));

const BUCKET = {
	CLOUDFLARE_R2_ACCESS_KEY_ID: 'key',
	CLOUDFLARE_R2_SECRET_ACCESS_KEY: 'secret',
	CLOUDFLARE_R2_ENDPOINT: 'https://account.r2.cloudflarestorage.com',
	CLOUDFLARE_R2_BUCKET_NAME: 'usercontent',
};
const KAPPA = {
	AUTH_KAPPA_ID: 'wiki',
	AUTH_KAPPA_SECRET: 'secret',
	AUTH_KAPPA_ISSUER: 'https://login.example/api/auth',
};

beforeEach(() => {
	Object.keys(env).forEach((name) => delete env[name]);
	vi.resetModules();
});

test.each([
	[
		'its own bucket and clears its cache',
		{ ...BUCKET, ...KAPPA },
		{ name: 'own bucket', clearCache: 'own cache' },
	],
	['the shared files without a bucket', KAPPA, { name: 'shared', clearCache: null }],
	['nothing without either', {}, null],
])('a wiki uses %s', async (_name, settings, expected) => {
	Object.assign(env, settings);

	expect((await import('./storage.server')).storage).toEqual(expected);
});
