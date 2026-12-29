UPDATE "Account" SET
	"access_token" = NULL,
	"refresh_token" = NULL,
	"id_token" = NULL,
	"expires_at" = NULL,
	"token_type" = NULL,
	"scope" = NULL,
	"session_state" = NULL
WHERE "provider" = 'twitch';
