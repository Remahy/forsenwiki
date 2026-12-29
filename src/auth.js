import { building } from '$app/environment';
import { env } from '$env/dynamic/private';
import { SvelteKitAuth } from '@auth/sveltekit';
import Twitch from '@auth/sveltekit/providers/twitch';
import { PrismaAdapter } from '@auth/prisma-adapter';

import prisma from '$lib/prisma.server';
import { endKappaSession, getKappaProvider, LOGIN_PROVIDER } from '$lib/kappa.server';
import { ACTIVITY_TYPES } from '$lib/constants/activity';
import { createActivity } from '$lib/db/activity/create';
import { emitActivity } from '$lib/db/activity/emit';
import { AccountTooYoung } from '$lib/errors/auth/AccountTooYoung';
import { NoUser } from '$lib/errors/auth/NoUser';
import { version } from '$lib/utils/version';

const { AUTH_TWITCH_ID, AUTH_TWITCH_SECRET, AUTH_TRUST_HOST } = env;

const isKappaLogin = LOGIN_PROVIDER === 'kappa';

if (!building && !isKappaLogin && (!AUTH_TWITCH_ID || !AUTH_TWITCH_SECRET)) {
	console.error(
		new Error(
			'Make sure AUTH_TWITCH_ID and AUTH_TWITCH_SECRET are defined in your environment file.'
		)
	);
	process.exit(1);
}

const adapter = PrismaAdapter(prisma);

/**
 * @typedef {{
 *	session?: { kappaSessionId: string, idToken?: string, accessToken?: string },
 *	account?: { twitchId?: string, linkedAt: Date },
 * }} Login
 */

/**
 * @param {Login} login
 * @returns {import('@auth/core/adapters').Adapter}
 */
const getAdapter = (login) => ({
	...adapter,
	async createSession(session) {
		// Technically logs you out of other sessions when you login.
		await prisma.session.deleteMany({ where: { userId: session.userId } });

		return prisma.session.create({ data: { ...session, ...login.session } });
	},
	// The tokens are left out, because they are only needed during the login.
	async linkAccount({ userId, type, provider, providerAccountId }) {
		await prisma.account.create({
			data: { userId, type, provider, providerAccountId, ...login.account },
		});
	},
	...(isKappaLogin && {
		async getUserByAccount(account) {
			const user = await adapter.getUserByAccount?.(account);
			const { twitchId } = login.account ?? {};

			if (user || !twitchId) {
				return user ?? null;
			}

			// Someone who joined before this wiki used KappaWiki.
			const twitchAccount = await prisma.account.findFirst({
				where: {
					provider: 'twitch',
					providerAccountId: twitchId,
					user: { accounts: { none: { provider: 'kappa' } } },
				},
				select: { userId: true },
			});

			if (!twitchAccount) {
				return null;
			}

			await prisma.account.create({
				data: { ...account, type: 'oidc', userId: twitchAccount.userId, ...login.account },
			});

			return (await adapter.getUserByAccount?.(account)) ?? null;
		},
		async getSessionAndUser(sessionToken) {
			const result = await adapter.getSessionAndUser?.(sessionToken);

			// KappaWiki can't end logins from before this wiki used it, so they have to log in again.
			return result && 'accessToken' in result.session && result.session.accessToken
				? result
				: null;
		},
		updateSession: () => null,
	}),
});

/**
 * @type {import('@auth/sveltekit/providers').Provider}
 */
const twitchProvider = (config) => {
	const twitch = Twitch(config);
	return {
		type: 'oauth',
		id: twitch.id,
		name: twitch.name,
		token: {
			url: `https://id.twitch.tv/oauth2/token?client_id=${AUTH_TWITCH_ID}&client_secret=${AUTH_TWITCH_SECRET}&grant_type=authorization_code`,
			params: {
				scope: '',
			},
		},
		authorization: {
			url: `https://id.twitch.tv/oauth2/authorize?response_type=code&client_id=${AUTH_TWITCH_ID}`,
			params: {
				scope: '',
			},
		},
		userinfo: {
			url: 'https://api.twitch.tv/helix/users',
			/**
			 * @param {{ tokens: { access_token: string }, provider: { id: string, userinfo: { url: string }, clientId: string } }} arg
			 */
			async request({ tokens, provider }) {
				const profiles = await fetch(provider.userinfo?.url, {
					headers: {
						Authorization: `Bearer ${tokens.access_token}`,
						'Client-Id': provider.clientId,
						'User-Agent': `forsenwiki/${version}`,
					},
				}).then(async (res) => await res.json());

				const profile = profiles?.data?.[0];
				if (!profile) {
					throw new NoUser('Could not find Twitch user');
				}

				/**
				 * @type {{ created_at: string, type: '' | 'staff' | 'admin' | 'global_mod' }}
				 */
				const { created_at } = profile;

				const isWhitelisted = await prisma.whitelistedAccounts.findFirst({
					where: {
						provider: provider.id,
						providerAccountId: profile.id,
					},
				});

				// Temporary 2 yr Twitch account creation limit
				if (
					new Date().getTime() - new Date(created_at).getTime() < 31_556_952_000 * 2 &&
					!isWhitelisted
				) {
					throw new AccountTooYoung('Your Twitch account is too new.');
				}

				// https://authjs.dev/reference/core/types#profile
				return {
					id: profile.id,
					name: profile.login,
					picture: profile.profile_image_url,
				};
			},
		},
		profile: twitch.profile,
		style: twitch.style,
	};
};

/**
 * @param {Login} login
 * @param {App.Locals} locals
 * @returns {import('@auth/sveltekit').SvelteKitAuthConfig}
 */
const getConfig = (login, locals) => ({
	trustHost: AUTH_TRUST_HOST === 'true' ? true : false,
	adapter: getAdapter(login),
	callbacks: {
		signIn({ account, profile }) {
			if (account?.provider === 'kappa') {
				const { sid, iat, twitch_id } = /** @type {Record<string, any>} */ (profile);

				login.session = {
					kappaSessionId: sid,
					idToken: account.id_token,
					accessToken: account.access_token,
				};
				login.account = {
					twitchId: twitch_id,
					linkedAt: new Date(iat * 1000),
				};
			}

			return true;
		},
		async session({ session, user }) {
			const { kappaSessionId, accessToken } = /** @type {Record<string, any>} */ (session);

			if (isKappaLogin && accessToken) {
				locals.kappaLogin = { sessionId: kappaSessionId, accessToken };
			}

			const userSettings = await prisma.userSettings.findUnique({
				where: { userId: user.id },
				omit: { id: true, userId: true },
			});

			return {
				expires: session.expires,
				user: {
					id: user.id,
					name: user.name,
					image: user.image,
					userSettings: userSettings || { streamerMode: false },
				},
			};
		},
	},
	pages: {
		error: '/auth-error',
	},
	events: {
		async createUser(message) {
			// TODO: Create user bio page.

			const {
				user: { id },
			} = message;

			if (id) {
				await prisma.userSettings.create({
					data: {
						userId: id,
						streamerMode: false,
					},
				});

				const activity = await createActivity(prisma, {
					type: ACTIVITY_TYPES.USER_REGISTER,
					userId: id,
				});

				await emitActivity({ id: activity.id });
			}
		},
		async signIn(message) {
			const {
				user: { id, name, image },
			} = message;
			const newName = message.profile?.name;
			const newPicture = message.profile?.picture;

			/**
			 * @type {{ name?: string, image?: string }}
			 */
			const updateObj = {};

			if (newName && newName !== name) {
				updateObj.name = newName;
			}

			if (newPicture && newPicture !== image) {
				updateObj.image = newPicture;
			}

			if (id && Object.keys(updateObj).length) {
				await adapter.updateUser?.({ id, ...updateObj });
			}

			if (id && name && updateObj.name) {
				await createActivity(prisma, {
					type: ACTIVITY_TYPES.USER_RENAME,
					userId: id,
					oldName: name,
					newName: updateObj.name,
				});
			}
		},
		async signOut(message) {
			const session = /** @type {{ idToken?: string } | null | undefined} */ (
				'session' in message ? message.session : null
			);

			if (session?.idToken) {
				await endKappaSession(session.idToken);
			}
		},
	},
	providers: [isKappaLogin ? getKappaProvider() : twitchProvider],
});

export const { handle, signIn, signOut } = SvelteKitAuth(async ({ locals }) =>
	getConfig({}, locals)
);
