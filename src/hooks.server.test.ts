import { beforeEach, expect, test, vi } from 'vitest';

import { handle } from './hooks.server';

const db = vi.hoisted(() => ({
	accounts: [] as {
		userId: string;
		provider: string;
		providerAccountId: string;
		twitchId: string | null;
	}[],
	bans: [] as string[],
	moderators: [] as string[],
	deleteSessions: vi.fn(),
}));
const isLoginActive = vi.hoisted(() => vi.fn());

vi.mock('$lib/prisma.server', () => ({
	Permissions: { MODERATE: 'MODERATE' },
	default: {
		account: {
			findMany: async ({ where }: { where: { userId: string } }) =>
				db.accounts.filter(({ userId }) => userId === where.userId),
		},
		ban: {
			findFirst: async ({ where }: { where: { twitchId: { in: string[] } } }) => {
				const twitchId = db.bans.find((id) => where.twitchId.in.includes(id));

				return twitchId ? { twitchId } : null;
			},
		},
		session: { deleteMany: db.deleteSessions },
		permission: {
			findFirst: async ({ where }: { where: { userId: string } }) =>
				db.moderators.includes(where.userId) ? { type: 'MODERATE' } : null,
		},
	},
}));
vi.mock('$env/static/private', () => ({ CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ZONE_ID: '' }));
vi.mock('$lib/cloudflare.server', () => ({ validateToken: vi.fn() }));
vi.mock('$lib/db/cache/prune', () => ({ startCachePruning: vi.fn() }));
vi.mock('$lib/db/content/prune', () => ({ startContentPruning: vi.fn() }));
vi.mock('$lib/goatcounter.server', () => ({}));
vi.mock('@sveltejs/kit/hooks', () => ({
	// Only the handle under test, without SvelteKit's request store.
	sequence: (_authentication: unknown, authorization: unknown) => authorization,
}));
vi.mock('$lib/kappa.server', () => ({ isLoginActive }));
vi.mock('./auth', () => ({ handle: vi.fn() }));

const getTwitchAccount = (userId: string, twitchId: string) => ({
	userId,
	provider: 'twitch',
	providerAccountId: twitchId,
	twitchId: null,
});

const send = (method: string, path: string, locals: object) =>
	handle({
		event: { locals, request: { method }, url: new URL(path, 'https://forsen.wiki') },
		resolve: async () => new Response('resolved'),
	} as never) as Promise<Response>;

const getLocals = async (userId: string | null) => {
	const locals = { auth: async () => (userId ? { user: { id: userId } } : null) };

	await send('GET', '/', locals);

	return locals as unknown as App.Locals;
};

const sendAsKappaUser = (method: string, path: string) =>
	send(method, path, {
		auth: async () => ({ user: { id: 'user' } }),
		kappaLogin: { sessionId: 'sid', accessToken: 'token' },
	});

beforeEach(() => {
	vi.clearAllMocks();
	db.accounts = [
		getTwitchAccount('user', 'twitch-user'),
		getTwitchAccount('moderator', 'twitch-moderator'),
	];
	db.bans = [];
	db.moderators = ['moderator'];
});

test('only someone whose Twitch ID is banned is blocked', async () => {
	db.bans = ['twitch-user'];

	expect(await getLocals('user')).toMatchObject({ isBlocked: true, isModerator: false });
	expect(await getLocals('moderator')).toMatchObject({ isBlocked: false, isModerator: true });
	expect(await getLocals(null)).toMatchObject({ isBlocked: false, isModerator: false });
});

test('a banned moderator is not a moderator', async () => {
	db.bans = ['twitch-moderator'];

	expect(await getLocals('moderator')).toMatchObject({ isBlocked: true, isModerator: false });
});

test('a ban holds for a new user after the old one was deleted', async () => {
	db.bans = ['twitch-user'];
	db.accounts = [getTwitchAccount('new-user', 'twitch-user')];

	expect(await getLocals('new-user')).toMatchObject({ isBlocked: true });
});

test('the session left after deleting an account is blocked', async () => {
	db.bans = ['twitch-user'];
	db.accounts = [];

	expect(await getLocals('user')).toMatchObject({ isBlocked: true });
});

test('a ban holds for someone who logs in through KappaWiki', async () => {
	db.bans = ['twitch-user'];
	const account = { userId: 'user', provider: 'kappa', providerAccountId: 'kappa-user' };

	db.accounts = [{ ...account, twitchId: 'twitch-user' }];
	expect(await getLocals('user')).toMatchObject({ isBlocked: true });

	db.accounts = [{ ...account, twitchId: 'someone-else' }];
	expect(await getLocals('user')).toMatchObject({ isBlocked: false });

	db.accounts = [{ ...account, twitchId: null }];
	expect(await getLocals('user')).toMatchObject({ isBlocked: true });
});

test('someone who logged out on KappaWiki cannot save, and is logged out here', async () => {
	isLoginActive.mockResolvedValue(false);

	for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
		const res = await sendAsKappaUser(method, '/api/a-new-route');

		expect(res.status).toBe(401);
		expect(await res.json()).toMatchObject({ message: expect.stringContaining('logged out') });
	}
	expect(isLoginActive).toHaveBeenCalledWith('token');
	expect(db.deleteSessions).toHaveBeenCalledWith({ where: { kappaSessionId: 'sid' } });
});

test('someone who is still logged in on KappaWiki can save', async () => {
	isLoginActive.mockResolvedValue(true);

	expect(await (await sendAsKappaUser('POST', '/api/post/create')).text()).toBe('resolved');
	expect(db.deleteSessions).not.toHaveBeenCalled();
});

test('KappaWiki is only asked when something is saved', async () => {
	await sendAsKappaUser('GET', '/w/forsen');
	await sendAsKappaUser('POST', '/api/adonis/frontpage');
	await sendAsKappaUser('POST', '/api/content/validate');
	await sendAsKappaUser('POST', '/api/utils/youtube');
	await send('POST', '/api/post/create', { auth: async () => ({ user: { id: 'user' } }) });
	await send('POST', '/backchannel-logout', { auth: async () => null });

	expect(isLoginActive).not.toHaveBeenCalled();
});
