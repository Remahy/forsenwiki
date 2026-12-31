import { beforeEach, expect, test, vi } from 'vitest';

type Config = {
	adapter: {
		createSession: (session: object) => Promise<object>;
		getSessionAndUser: (sessionToken: string) => Promise<object | null>;
		getUserByAccount: (account: object) => Promise<object | null>;
		linkAccount: (account: object) => Promise<void>;
	};
	callbacks: {
		session: (args: { session: object; user: object }) => Promise<object>;
		signIn: (args: { account: object; profile: object }) => boolean;
	};
	providers: { id: string }[];
};

const state = vi.hoisted(() => ({ getConfig: null as unknown }));
const db = vi.hoisted(() => ({
	account: { create: vi.fn(), findFirst: vi.fn(), findUnique: vi.fn() },
	session: { create: vi.fn(), deleteMany: vi.fn(), findUnique: vi.fn() },
	userSettings: { findUnique: async () => ({ streamerMode: true }) },
}));

vi.mock('$app/env/private', () => ({
	AUTH_TRUST_HOST: 'true',
	AUTH_TWITCH_ID: undefined,
	AUTH_TWITCH_SECRET: undefined,
	AUTH_KAPPA_ID: 'id',
	AUTH_KAPPA_SECRET: 'secret',
	AUTH_KAPPA_ISSUER: 'https://login.example/api/auth',
}));
vi.mock('@auth/sveltekit', () => ({
	SvelteKitAuth: (getConfig: unknown) => {
		state.getConfig = getConfig;

		return {};
	},
}));
vi.mock('#lib/prisma.server.js', () => ({
	default: db,
}));
vi.mock('#lib/db/activity/emit.js', () => ({ emitActivity: vi.fn() }));

const getConfig = async (locals = {}) => {
	await import('./auth');

	return (state.getConfig as (event: { locals: object }) => Promise<Config>)({ locals });
};

beforeEach(() => {
	vi.resetAllMocks();
});

test('the session shown to the page has no session token or other columns', async () => {
	const expires = new Date();
	const user = {
		id: 'user',
		name: 'forsen',
		image: 'https://example.com/forsen.png',
		email: 'forsen@example.com',
		createdAt: new Date(),
	};
	const session = {
		sessionToken: 'secret',
		idToken: 'secret',
		accessToken: 'secret',
		kappaSessionId: 'sid',
		userId: 'user',
		expires,
		createdAt: new Date(),
		user,
	};

	const locals = {};
	const { callbacks } = await getConfig(locals);

	expect(await callbacks.session({ session, user })).toEqual({
		expires,
		user: {
			id: 'user',
			name: 'forsen',
			image: 'https://example.com/forsen.png',
			userSettings: { streamerMode: true },
		},
	});
	expect(locals).toEqual({ kappaLogin: { sessionId: 'sid', accessToken: 'secret' } });
});

test('two people logging in at once keep their own KappaWiki login', async () => {
	const logIn = (config: Config, name: string) =>
		config.callbacks.signIn({
			account: { provider: 'kappa', id_token: `token-${name}`, access_token: `access-${name}` },
			profile: { sid: `sid-${name}`, iat: 1000, twitch_id: `twitch-${name}` },
		});
	const save = async ({ adapter }: Config, name: string) => {
		const account = { userId: name, type: 'oidc', provider: 'kappa', providerAccountId: name };
		await adapter.linkAccount({ ...account, access_token: 'secret' });
		await adapter.createSession({ sessionToken: name, userId: name });

		expect(db.account.create).toHaveBeenLastCalledWith({
			data: { ...account, twitchId: `twitch-${name}`, linkedAt: new Date(1_000_000) },
		});
		expect(db.session.create).toHaveBeenLastCalledWith({
			data: {
				sessionToken: name,
				userId: name,
				kappaSessionId: `sid-${name}`,
				idToken: `token-${name}`,
				accessToken: `access-${name}`,
			},
		});
	};
	const [first, second] = [await getConfig(), await getConfig()];

	expect(first.providers.map(({ id }) => id)).toEqual(['kappa']);
	expect(logIn(first, 'a')).toBe(true);
	expect(logIn(second, 'b')).toBe(true);
	await save(first, 'a');
	await save(second, 'b');
});

test('someone who joined with Twitch keeps their user', async () => {
	const { adapter, callbacks } = await getConfig();
	const account = { provider: 'kappa', providerAccountId: 'kappa-user' };
	const user = { id: 'old-user' };
	db.account.findFirst.mockResolvedValue({ userId: 'old-user' });
	db.account.create.mockImplementation(() => db.account.findUnique.mockResolvedValue({ user }));

	// Auth.js looks once before the `signIn` callback and once after it.
	expect(await adapter.getUserByAccount(account)).toBeNull();
	callbacks.signIn({ account, profile: { sid: 'sid', iat: 1000, twitch_id: 'twitch-user' } });
	expect(await adapter.getUserByAccount(account)).toBe(user);

	expect(db.account.create).toHaveBeenCalledExactlyOnceWith({
		data: {
			...account,
			type: 'oidc',
			userId: 'old-user',
			twitchId: 'twitch-user',
			linkedAt: new Date(1_000_000),
		},
	});
});

test('nobody is linked without a Twitch ID', async () => {
	const { adapter, callbacks } = await getConfig();
	const account = { provider: 'kappa', providerAccountId: 'kappa-user' };
	db.account.findFirst.mockResolvedValue({ userId: 'old-user' });

	callbacks.signIn({ account, profile: { sid: 'sid', iat: 1000 } });

	expect(await adapter.getUserByAccount(account)).toBeNull();
	expect(db.account.create).not.toHaveBeenCalled();
});

test('logins from before KappaWiki do not count', async () => {
	const { adapter } = await getConfig();
	const session = { sessionToken: 'token', userId: 'user', user: { id: 'user' } };

	db.session.findUnique.mockResolvedValue({ ...session, accessToken: null });
	expect(await adapter.getSessionAndUser('token')).toBeNull();

	db.session.findUnique.mockResolvedValue({ ...session, accessToken: 'token' });
	expect(await adapter.getSessionAndUser('token')).toMatchObject({ user: { id: 'user' } });
});

test("a login with Twitch does not save Twitch's tokens", async () => {
	vi.resetModules();
	vi.doMock('$app/env/private', () => ({
		AUTH_TRUST_HOST: undefined,
		AUTH_TWITCH_ID: 'id',
		AUTH_TWITCH_SECRET: 'secret',
		AUTH_KAPPA_ID: undefined,
		AUTH_KAPPA_SECRET: undefined,
		AUTH_KAPPA_ISSUER: undefined,
	}));
	const { adapter, providers } = await getConfig();
	const account = {
		userId: 'user',
		type: 'oauth',
		provider: 'twitch',
		providerAccountId: 'twitch-user',
	};

	await adapter.linkAccount({ ...account, access_token: 'secret', refresh_token: 'secret' });

	expect(providers).toHaveLength(1);
	expect(db.account.create).toHaveBeenCalledWith({ data: account });
});
