// @vitest-environment node
import { generateKeyPair, SignJWT } from 'jose';
import type { JWTPayload } from 'jose';
import { beforeEach, expect, test, vi } from 'vitest';

const ISSUER = 'https://kappa.wiki/api/auth';
const LOGOUT = 'http://schemas.openid.net/event/backchannel-logout';

const env = vi.hoisted(() => ({ AUTH_KAPPA_ID: 'wiki', AUTH_KAPPA_SECRET: 'secret' }));
const db = vi.hoisted(() => ({
	session: { deleteMany: vi.fn() },
}));
const { publicKey, privateKey } = await generateKeyPair('EdDSA');

vi.mock('$env/dynamic/private', () => ({ env }));
vi.mock('$lib/prisma.server', () => ({ default: db }));
vi.mock('jose', async (importOriginal) => ({
	...(await importOriginal<typeof import('jose')>()),
	createRemoteJWKSet: () => async () => publicKey,
}));

const sign = (payload: JWTPayload, typ: string, key = privateKey) =>
	new SignJWT({ iss: ISSUER, aud: 'wiki', jti: 'id', ...payload })
		.setProtectedHeader({ alg: 'EdDSA', typ })
		.setIssuedAt()
		.setExpirationTime('2m')
		.sign(key);

const signLogout = (payload: JWTPayload = {}, typ = 'logout+jwt', key = privateKey) =>
	sign({ sid: 'kappa-session', events: { [LOGOUT]: {} }, ...payload }, typ, key);

const sendLogout = async (token: string) => {
	const { POST } = await import('../routes/backchannel-logout/+server');
	const body = new URLSearchParams({ logout_token: token });
	const request = new Request('https://forsen.wiki/backchannel-logout', { method: 'POST', body });

	return POST({ request } as never);
};

beforeEach(() => {
	vi.clearAllMocks();
	vi.spyOn(console, 'warn').mockImplementation(() => {});
});

test('a logout message ends the sessions of that kappa.wiki login', async () => {
	expect((await sendLogout(await signLogout())).status).toBe(200);
	expect(db.session.deleteMany).toHaveBeenCalledWith({
		where: { kappaSessionId: 'kappa-session' },
	});
});

test('other tokens log nobody out', async () => {
	const other = await generateKeyPair('EdDSA');
	const tokens = [
		'',
		await signLogout({}, 'JWT'),
		await signLogout({}, 'logout+jwt', other.privateKey),
		await signLogout({ aud: 'another-wiki' }),
		await signLogout({ iss: 'https://evil.example' }),
		await signLogout({ sid: undefined }),
		await signLogout({ sid: null }),
		await signLogout({ nonce: 'nonce' }),
		await signLogout({ events: { 'https://example.com/another-event': {} } }),
	];

	for (const token of tokens) {
		expect((await sendLogout(token)).status).toBe(400);
	}
	expect(db.session.deleteMany).not.toHaveBeenCalled();
});
