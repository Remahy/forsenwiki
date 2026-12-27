import { expect, test, vi } from 'vitest';

type Config = {
	callbacks: { session: (args: { session: object; user: object }) => Promise<object> };
};

const state = vi.hoisted(() => ({ config: null as unknown }));

vi.mock('$env/static/private', () => ({
	AUTH_TWITCH_ID: 'id',
	AUTH_TWITCH_SECRET: 'secret',
	AUTH_TRUST_HOST: 'true',
}));
vi.mock('@auth/sveltekit', () => ({
	SvelteKitAuth: (config: unknown) => {
		state.config = config;

		return {};
	},
}));
vi.mock('$lib/prisma.server', () => ({
	default: { userSettings: { findUnique: async () => ({ streamerMode: true }) } },
}));
vi.mock('$lib/db/activity/emit', () => ({ emitActivity: vi.fn() }));

test('the session shown to the page has no session token or other columns', async () => {
	await import('./auth');

	const expires = new Date();
	const user = {
		id: 'user',
		name: 'forsen',
		image: 'https://example.com/forsen.png',
		email: 'forsen@example.com',
		createdAt: new Date(),
	};
	const session = { sessionToken: 'secret', userId: 'user', expires, createdAt: new Date(), user };

	const { callbacks } = state.config as Config;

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
