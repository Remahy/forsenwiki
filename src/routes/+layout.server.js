import { LOGIN_PROVIDER } from '$lib/kappa.server';
import { storage } from '$lib/s3/storage.server';

export const load = async (event) => {
	const session = await event.locals.auth();

	const sanitizedSessionData = session
		? {
				expires: session.expires,
				user: {
					name: session.user?.name,
					image: session.user?.image,
					userSettings: session.user?.userSettings,
				},
			}
		: null;

	return {
		session: sanitizedSessionData,
		isModerator: event.locals.isModerator,
		loginProvider: LOGIN_PROVIDER,
		uploadLimits: storage?.getLimits() ?? null,
		hasKappaWikiSearch: !!session && !!storage?.search,
	};
};
