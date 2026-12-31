import { beforeEach, expect, test, vi } from 'vitest';

const env = vi.hoisted((): Record<string, string | undefined> => ({
	AUTH_KAPPA_ID: undefined,
	AUTH_KAPPA_SECRET: undefined,
	AUTH_KAPPA_ISSUER: undefined,
	CLOUDFLARE_R2_ACCESS_KEY_ID: undefined,
	CLOUDFLARE_R2_SECRET_ACCESS_KEY: undefined,
	CLOUDFLARE_R2_ENDPOINT: undefined,
	CLOUDFLARE_R2_BUCKET_NAME: undefined,
}));
vi.mock('$app/env/private', () => env);
vi.mock('#lib/cloudflare.server.js', () => ({ invalidateFileCache: 'own cache' }));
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
	Object.keys(env).forEach((name) => (env[name] = undefined));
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
