import { building } from '$app/env';
import { defineEnvVars } from '@sveltejs/kit/env';

// The Docker image is built without settings.
/** @param {string} [value] */
const required = (value) => {
	if (!value && !building) {
		throw new Error('Value is missing.');
	}

	return value ?? '';
};

/** @param {string} [value] */
const optional = (value) => value || undefined;

export const variables = defineEnvVars({
	DATABASE_URL: { schema: required },

	// Auth.js reads the ones that start with AUTH_ by itself too.
	AUTH_SECRET: { schema: required },
	AUTH_TRUST_HOST: { schema: optional },
	AUTH_TWITCH_ID: { schema: optional },
	AUTH_TWITCH_SECRET: { schema: optional },
	AUTH_KAPPA_ID: { schema: optional },
	AUTH_KAPPA_SECRET: { schema: optional },
	AUTH_KAPPA_ISSUER: { schema: optional },

	CLOUDFLARE_API_TOKEN: { schema: optional },
	CLOUDFLARE_ZONE_ID: { schema: optional },
	CLOUDFLARE_STATIC_ZONE_ID: { schema: optional },
	CLOUDFLARE_R2_ACCESS_KEY_ID: { schema: optional },
	CLOUDFLARE_R2_SECRET_ACCESS_KEY: { schema: optional },
	CLOUDFLARE_R2_ENDPOINT: { schema: optional },
	CLOUDFLARE_R2_BUCKET_NAME: { schema: optional },
	UPLOAD_MAX_FILES_PER_HOUR: { schema: optional },
	UPLOAD_MAX_GIB_PER_DAY: { schema: optional },

	GOATCOUNTER_API_KEY: { schema: optional },
	GOATCOUNTER_DISABLED: { schema: optional },
	GOATCOUNTER_URL: { schema: (value) => value || 'http://goatcounter:8080' },
	ACTIVITY_WEBHOOK_URLS: { schema: optional },

	// Also listed in worker/publicEnv.js.
	PUBLIC_DOMAIN: { schema: required, public: true },
	PUBLIC_STATIC_DOMAIN: { schema: required, public: true },
	PUBLIC_WIKI_NAME: { schema: required, public: true },
	PUBLIC_STREAMER_NAME: { schema: required, public: true },
	PUBLIC_REPOSITORY_URL: { schema: required, public: true },
	PUBLIC_CLOUDFLARE_IMAGES: { schema: optional, public: true },
	PUBLIC_LOGO_URL: { schema: optional, public: true },
	PUBLIC_FAVICON_URL: { schema: optional, public: true },
	PUBLIC_LEGAL_NAME: { schema: optional, public: true },
	PUBLIC_EMAIL_DOMAIN: { schema: optional, public: true },
	PUBLIC_LAUNCH_DATE: { schema: optional, public: true },
	PUBLIC_DISCORD_URL: { schema: optional, public: true },
	PUBLIC_DISCORD_NAME: { schema: optional, public: true },
	PUBLIC_WIKI_TWITCH: { schema: optional, public: true },
	PUBLIC_WATCH_TWITCH: { schema: optional, public: true },
});
