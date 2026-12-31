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
const checkLogin = vi.hoisted(() => vi.fn());

vi.mock('#lib/prisma.server.js', () => ({
	Permissions: { MODERATE: 'MODERATE' },
	default: {
		account: {
			findMany: async ({ where }: { where: { userId: string } }) =>
				db.accounts.filter(({ userId }) => userId === where.userId),
		},
		ban: {
			findFirst: async ({ where }: { where: { twitchId: { in: string[] } } }) => {
				const twitchId = db.bans.find((id) => where.twitchId.in.includes(id));

				return twitchId ? { reason: 'Vandalism' } : null;
			},
		},
		session: { deleteMany: db.deleteSessions },
		permission: {
			findFirst: async ({ where }: { where: { userId: string } }) =>
				db.moderators.includes(where.userId) ? { type: 'MODERATE' } : null,
		},
	},
}));
vi.mock('$app/env/private', () => ({
	CLOUDFLARE_API_TOKEN: undefined,
	CLOUDFLARE_ZONE_ID: undefined,
}));
vi.mock('#lib/cloudflare.server.js', () => ({ validateToken: vi.fn() }));
vi.mock('#lib/db/cache/prune.js', () => ({ startCachePruning: vi.fn() }));
vi.mock('#lib/db/content/prune.js', () => ({ startContentPruning: vi.fn() }));
vi.mock('#lib/goatcounter.server.js', () => ({}));
vi.mock('@sveltejs/kit/hooks', () => ({
	// Only the handle under test, without SvelteKit's request store.
	sequence: (_authentication: unknown, authorization: unknown) => authorization,
}));
vi.mock('#lib/kappa.server.js', () => ({ checkLogin }));
vi.mock('./auth', () => ({ handle: vi.fn() }));

const getTwitchAccount = (userId: string, twitchId: string) => ({
	userId,
	provider: 'twitch',
	providerAccountId: twitchId,
	twitchId: null,
});

const send = (method: string, path: string, locals: object, route = path) =>
	handle({
		event: {
			locals,
			request: { method },
			route: { id: route },
			isDataRequest: method === 'GET',
			url: new URL(path, 'https://forsen.wiki'),
		},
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
	checkLogin.mockResolvedValue({ isActive: false, banMessage: null });

	for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
		const res = await sendAsKappaUser(method, '/api/a-new-route');

		expect(res.status).toBe(401);
		expect(await res.json()).toMatchObject({ message: expect.stringContaining('logged out') });
	}
	expect(checkLogin).toHaveBeenCalledWith('token');
	expect(db.deleteSessions).toHaveBeenCalledWith({ where: { kappaSessionId: 'sid' } });
});

test('someone who is still logged in on KappaWiki can save', async () => {
	checkLogin.mockResolvedValue({ isActive: true, banMessage: null });

	expect(await (await sendAsKappaUser('POST', '/api/post/create')).text()).toBe('resolved');
	expect(db.deleteSessions).not.toHaveBeenCalled();
});

test('KappaWiki is not asked when someone only reads', async () => {
	await sendAsKappaUser('GET', '/w/forsen');
	await sendAsKappaUser('POST', '/api/adonis/frontpage');
	await sendAsKappaUser('POST', '/api/content/validate');
	await sendAsKappaUser('POST', '/api/utils/youtube');
	await send('POST', '/api/post/create', { auth: async () => ({ user: { id: 'user' } }) });
	await send('POST', '/backchannel-logout', { auth: async () => null });

	expect(checkLogin).not.toHaveBeenCalled();
});

const SAVING_PATHS = [
	'/api/content',
	'/api/content/some-id',
	'/api/content/uploaded',
	'/api/content/validate',
	'/api/post/create',
	'/api/post/update/forsen',
];

test('someone banned on this wiki cannot change anything, and sees why', async () => {
	db.bans = ['twitch-user'];
	const locals = { auth: async () => ({ user: { id: 'user' } }) };

	for (const path of SAVING_PATHS) {
		const res = await send('POST', path, locals);

		expect(res.status).toBe(403);
		expect(await res.json()).toEqual({
			message: 'You are banned on this wiki. Reason: Vandalism',
		});
	}
	expect(await (await send('GET', '/w/forsen', locals)).text()).toBe('resolved');
	expect(await (await send('POST', '/api/user/settings', locals)).text()).toBe('resolved');
	expect(await (await send('DELETE', '/api/user', locals)).text()).toBe('resolved');
});

test('someone banned on KappaWiki stays logged in, but cannot change anything', async () => {
	checkLogin.mockResolvedValue({ isActive: true, banMessage: 'You are banned on all wikis.' });

	const res = await sendAsKappaUser('POST', '/api/post/create');

	expect(res.status).toBe(403);
	expect(await res.json()).toEqual({ message: 'You are banned on all wikis.' });
	expect(db.deleteSessions).not.toHaveBeenCalled();
	expect(await (await sendAsKappaUser('GET', '/w/forsen')).text()).toBe('resolved');
	expect(await (await sendAsKappaUser('POST', '/api/user/settings')).text()).toBe('resolved');
});

test('someone banned sees why before they start writing', async () => {
	const kappaLogin = { sessionId: 'sid', accessToken: 'token' };
	const auth = async () => ({ user: { id: 'user' } });

	for (const [path, route] of [
		['/create', '/create'],
		['/w/forsen/edit', '/w/[title]/edit'],
	]) {
		const locals = { auth, kappaLogin } as unknown as App.Locals;

		checkLogin.mockResolvedValue({ isActive: true, banMessage: 'You are banned on all wikis.' });
		expect(await (await send('GET', path, locals, route)).text()).toBe('resolved');
		expect(locals.banMessage).toBe('You are banned on all wikis.');

		checkLogin.mockResolvedValue({ isActive: true, banMessage: null });
		await send('GET', path, locals, route);
		expect(locals.banMessage).toBeNull();

		db.bans = ['twitch-user'];
		await send('GET', path, locals, route);
		expect(locals.banMessage).toBe('You are banned on this wiki. Reason: Vandalism');
		db.bans = [];
	}
});

test('someone who logged out on KappaWiki can still open the editor', async () => {
	checkLogin.mockResolvedValue({ isActive: false, banMessage: null });

	expect(await (await sendAsKappaUser('GET', '/create')).text()).toBe('resolved');
	expect(db.deleteSessions).not.toHaveBeenCalled();
});
