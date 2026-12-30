// @vitest-environment node
import { generateKeyPair, SignJWT } from 'jose';
import type { JWTPayload } from 'jose';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { checkLogin } from './kappa.server';

const ISSUER = 'https://login.example/api/auth';
const LOGOUT = 'http://schemas.openid.net/event/backchannel-logout';
const PURGED = 'https://schemas.openid.net/secevent/risc/event-type/account-purged';

const env = vi.hoisted(() => ({
	AUTH_KAPPA_ID: 'wiki',
	AUTH_KAPPA_SECRET: 'secret',
	AUTH_KAPPA_ISSUER: 'https://login.example/api/auth',
}));
const db = vi.hoisted(() => ({
	account: { findFirst: vi.fn() },
	session: { deleteMany: vi.fn() },
}));
const anonymizeUser = vi.hoisted(() => vi.fn());
const { publicKey, privateKey } = await generateKeyPair('EdDSA');

vi.mock('$env/dynamic/private', () => ({ env }));
vi.mock('$env/dynamic/public', () => ({
	env: { PUBLIC_KAPPA_NAME: 'Login', PUBLIC_KAPPA_HOST: 'login.example' },
}));
vi.mock('$lib/prisma.server', () => ({ default: db }));
vi.mock('$lib/db/user/anonymize', () => ({ anonymizeUser }));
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

const signPurge = (payload: JWTPayload = {}, typ = 'secevent+jwt') =>
	sign(
		{
			toe: 1000.5,
			sub_id: { format: 'iss_sub', iss: ISSUER, sub: 'kappa-user' },
			events: { [PURGED]: {} },
			...payload,
		},
		typ
	);

const sendLogout = async (token: string) => {
	const { POST } = await import('../routes/backchannel-logout/+server');
	const body = new URLSearchParams({ logout_token: token });
	const request = new Request('https://forsen.wiki/backchannel-logout', { method: 'POST', body });

	return POST({ request } as never);
};

const sendPurge = async (token: string) => {
	const { POST } = await import('../routes/security-events/+server');
	const request = new Request('https://forsen.wiki/security-events', {
		method: 'POST',
		body: token,
	});

	return POST({ request } as never);
};

beforeEach(() => {
	vi.clearAllMocks();
	vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
	vi.unstubAllGlobals();
});

test('a logout message ends the sessions of that KappaWiki login', async () => {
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
		await signLogout({ events: { [PURGED]: {} } }),
		await signPurge(),
	];

	for (const token of tokens) {
		expect((await sendLogout(token)).status).toBe(400);
	}
	expect(db.session.deleteMany).not.toHaveBeenCalled();
});

test('a deletion message anonymizes the account that was linked before it', async () => {
	db.account.findFirst.mockResolvedValue({ userId: 'user' });

	expect((await sendPurge(await signPurge())).status).toBe(202);
	expect(db.account.findFirst).toHaveBeenCalledWith({
		where: {
			provider: 'kappa',
			providerAccountId: 'kappa-user',
			linkedAt: { lte: new Date(1_000_500) },
		},
		select: { userId: true },
	});
	expect(anonymizeUser).toHaveBeenCalledWith('user');
});

test('a deletion message for an account that is already gone is accepted', async () => {
	db.account.findFirst.mockResolvedValue(null);

	expect((await sendPurge(await signPurge())).status).toBe(202);
	expect(anonymizeUser).not.toHaveBeenCalled();
});

test('other tokens delete nobody', async () => {
	const tokens = [
		'',
		await signLogout(),
		await signPurge({}, 'JWT'),
		await signPurge({ aud: 'another-wiki' }),
		await signPurge({ toe: undefined }),
		await signPurge({ toe: 'yesterday' }),
		await signPurge({ sub_id: { format: 'iss_sub', iss: ISSUER } }),
		await signPurge({ events: { [LOGOUT]: {} } }),
		await signPurge({
			sub_id: { format: 'iss_sub', iss: 'https://evil.example', sub: 'kappa-user' },
		}),
	];

	for (const token of tokens) {
		expect((await sendPurge(token)).status).toBe(400);
	}
	expect(db.account.findFirst).not.toHaveBeenCalled();
	expect(anonymizeUser).not.toHaveBeenCalled();
});

test('asks KappaWiki if a login is still active', async () => {
	const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ active: false }));
	vi.stubGlobal('fetch', fetch);

	expect(await checkLogin('token')).toEqual({ isActive: false, banMessage: null });

	const [url, { headers, body }] = fetch.mock.calls[0];
	expect(url).toBe(`${ISSUER}/oauth2/introspect`);
	expect(headers).toEqual({ Authorization: `Basic ${btoa('wiki:secret')}` });
	expect(String(body)).toBe('token=token&token_type_hint=access_token');

	fetch.mockResolvedValue(Response.json({ active: true }));
	expect(await checkLogin('token')).toEqual({ isActive: true, banMessage: null });
});

test('a ban on KappaWiki comes with its reason', async () => {
	const answer = { active: true, banned: true, ban_reason: 'Spam bot' };
	vi.stubGlobal('fetch', async () => Response.json(answer));

	expect(await checkLogin('token')).toEqual({
		isActive: true,
		banMessage: 'You are banned on all wikis. Reason: Spam bot',
	});
});

test('people can save while KappaWiki is down', async () => {
	const fetch = vi.fn();
	vi.stubGlobal('fetch', fetch);

	fetch.mockRejectedValueOnce(new TypeError('fetch failed'));
	expect(await checkLogin('token')).toEqual({ isActive: true, banMessage: null });

	fetch.mockResolvedValueOnce(new Response('Bad gateway', { status: 502 }));
	expect(await checkLogin('token')).toEqual({ isActive: true, banMessage: null });

	fetch.mockResolvedValueOnce(new Response('<html>'));
	expect(await checkLogin('token')).toEqual({ isActive: true, banMessage: null });
});
