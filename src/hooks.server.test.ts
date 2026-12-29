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
}));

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
vi.mock('./auth', () => ({ handle: vi.fn() }));

const getTwitchAccount = (userId: string, twitchId: string) => ({
	userId,
	provider: 'twitch',
	providerAccountId: twitchId,
	twitchId: null,
});

const getLocals = async (userId: string | null) => {
	const locals = { auth: async () => (userId ? { user: { id: userId } } : null) };

	await handle({ event: { locals }, resolve: async () => new Response() } as never);

	return locals as unknown as App.Locals;
};

beforeEach(() => {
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

test('a ban holds for someone who logs in through kappa.wiki', async () => {
	db.bans = ['twitch-user'];
	const account = { userId: 'user', provider: 'kappa', providerAccountId: 'kappa-user' };

	db.accounts = [{ ...account, twitchId: 'twitch-user' }];
	expect(await getLocals('user')).toMatchObject({ isBlocked: true });

	db.accounts = [{ ...account, twitchId: 'someone-else' }];
	expect(await getLocals('user')).toMatchObject({ isBlocked: false });

	db.accounts = [{ ...account, twitchId: null }];
	expect(await getLocals('user')).toMatchObject({ isBlocked: true });
});
