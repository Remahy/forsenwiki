import { expect, test, vi } from 'vitest';

type Config = {
	adapter: {
		createSession: (session: object) => Promise<object>;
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
	account: { create: vi.fn() },
	session: { create: vi.fn(), deleteMany: vi.fn() },
	userSettings: { findUnique: async () => ({ streamerMode: true }) },
}));

vi.mock('$env/dynamic/private', () => ({
	env: {
		AUTH_KAPPA_ID: 'id',
		AUTH_KAPPA_SECRET: 'secret',
		AUTH_KAPPA_ISSUER: 'https://login.example/api/auth',
	},
}));
vi.mock('$env/static/private', () => ({
	AUTH_TWITCH_ID: 'id',
	AUTH_TWITCH_SECRET: 'secret',
	AUTH_TRUST_HOST: 'true',
}));
vi.mock('@auth/sveltekit', () => ({
	SvelteKitAuth: (getConfig: unknown) => {
		state.getConfig = getConfig;

		return {};
	},
}));
vi.mock('$lib/prisma.server', () => ({
	default: db,
}));
vi.mock('$lib/db/activity/emit', () => ({ emitActivity: vi.fn() }));

const getConfig = async () => {
	await import('./auth');

	return (state.getConfig as () => Promise<Config>)();
};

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
		userId: 'user',
		expires,
		createdAt: new Date(),
		user,
	};

	const { callbacks } = await getConfig();

	expect(await callbacks.session({ session, user })).toEqual({
		expires,
		user: {
			id: 'user',
			name: 'forsen',
			image: 'https://example.com/forsen.png',
			userSettings: { streamerMode: true },
		},
	});
});

test('two people logging in at once keep their own KappaWiki login', async () => {
	const logIn = (config: Config, name: string) =>
		config.callbacks.signIn({
			account: { provider: 'kappa', id_token: `token-${name}`, access_token: 'secret' },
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
