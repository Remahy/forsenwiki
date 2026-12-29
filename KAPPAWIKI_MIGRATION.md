# KappaWiki migration

Moves logins from Twitch to KappaWiki.

## Pre-launch

1. [ ] Leave `AUTH_KAPPA_ID`, `AUTH_KAPPA_SECRET` and `AUTH_KAPPA_ISSUER` empty in `.env`.
2. [ ] Add these to `.env`. The first two replace the `VITE_*` lines, but keep those for now, the old version needs them if you have to go back.

```
PUBLIC_DOMAIN=https://${DOMAIN}
PUBLIC_STATIC_DOMAIN=https://cdn.kappa.wiki
PUBLIC_STREAMER_NAME=forsen
PUBLIC_LOGO_URL=/forsen-logo.svg
PUBLIC_FAVICON_URL=/favicon.png
PUBLIC_WIKI_NAME="Forsen Wiki"
PUBLIC_LEGAL_NAME=ForsenWiki
PUBLIC_REPOSITORY_URL=https://github.com/Remahy/forsenwiki
PUBLIC_DISCORD_URL=https://discord.gg/ht5TqyEABp
PUBLIC_DISCORD_NAME=KappaWiki
PUBLIC_WIKI_TWITCH=ForsenWiki
PUBLIC_WATCH_TWITCH=Spectatorsen
PUBLIC_LAUNCH_DATE=2024-05-25T11:42:29.000Z
```

3. [ ] docker compose exec -T postgres pg_dump -U postgres forsenwiki > ~/db_backup.sql
4. [ ] git pull
5. [ ] docker compose up -d --build
6. [ ] Check that the notice shows, and that logging in with Twitch still works.
7. [ ] DELETE ~/db_backup.sql, and the `VITE_*` lines in `.env`.

## Launching KappaWiki

Don't share the address yet, the new privacy policy hasn't started.

1. [ ] Point kappa.wiki at the server, the same way as forsen.wiki.
2. [ ] Create an application at https://dev.twitch.tv/console with the redirect URL `https://kappa.wiki/api/auth/callback/twitch`. Keep the old one of forsen.wiki.
3. [ ] In the folder of forsenwiki, set `KAPPA_DOMAIN=kappa.wiki` in `.env`.
4. [ ] docker compose up -d caddy
5. [ ] git clone https://github.com/Remahy/kappawiki.git, next to forsenwiki.
6. [ ] In the folder of kappawiki, copy `.env.production.example` to `.env`. Fill it in, and uncomment `COMPOSE_FILE`.
7. [ ] docker compose up -d --build
8. [ ] Log in at https://kappa.wiki.
9. [ ] docker compose exec kappawiki npm run make-admin [your-twitch-id]
10. [ ] Check that https://kappa.wiki/bans opens.
11. [ ] docker compose exec kappawiki npm run register-wikis
12. [ ] Keep the three `AUTH_KAPPA_*` lines somewhere safe. The secret is only shown once. Don't put them in `.env` yet.
13. [ ] Check that both sites can reach each other. Both have to print 200:

```sh
# In the folder of forsenwiki
docker compose exec sveltekit node -e "fetch('https://kappa.wiki/api/auth/.well-known/openid-configuration').then((r) => console.log(r.status))"

# In the folder of kappawiki
docker compose exec kappawiki node -e "fetch('https://forsen.wiki').then((r) => console.log(r.status))"
```

## Testing KappaWiki migration

On your own computer, with a copy of the live database.

**Never use the live `CLOUDFLARE_*` values or `ACTIVITY_WEBHOOK_URLS` here.** The copy could delete real files or post to Discord. Keep the ones from `.env.development.example`.

1. [ ] On the server: docker compose exec -T postgres pg_dump -U postgres forsenwiki > ~/db_backup.sql
2. [ ] Copy ~/db_backup.sql to your computer, and delete it on the server.
3. [ ] docker exec [postgres-container-id] createdb -U postgres rehearsal
4. [ ] cat ~/db_backup.sql | docker exec -i [postgres-container-id] psql -q -U postgres rehearsal
5. [ ] Change the database in `DATABASE_URL` to `rehearsal`.
6. [ ] npm run prisma:migrate-deploy
7. [ ] Start KappaWiki, and connect the two as in "Trying it with a wiki" in its [README](https://github.com/Remahy/kappawiki#trying-it-with-a-wiki).
8. [ ] Log in. Check that:
   - [ ] you still have your old account, with your edits and uploads
   - [ ] you are still a moderator
   - [ ] saving an edit works
   - [ ] saving still works when KappaWiki is stopped
   - [ ] logging out on KappaWiki logs you out here
   - [ ] a second Twitch account, banned on `/bans`, can't save and sees the reason
   - [ ] deleting that account on KappaWiki anonymizes it here
9. [ ] Change `DATABASE_URL` back.
10. [ ] docker exec [postgres-container-id] dropdb -U postgres rehearsal
11. [ ] DELETE ~/db_backup.sql.

## KappaWiki release

1. [ ] docker compose exec -T postgres pg_dump -U postgres forsenwiki > ~/db_backup.sql
2. [ ] Put the three `AUTH_KAPPA_*` lines in `.env`.
3. [ ] docker compose up -d sveltekit
4. [ ] Log in, and check that you still have your old account and can save an edit.
5. [ ] Log out on https://kappa.wiki, and check that you are logged out here.
6. [ ] Ask a moderator to log in and save an edit too.
7. [ ] Remove the notice, and deploy.
8. [ ] DELETE ~/db_backup.sql, once everything has worked for a few days.

## Going back

1. Empty the three `AUTH_KAPPA_*` lines in `.env`, but keep a copy.
2. docker compose up -d sveltekit

KappaWiki accounts can't be used again if we go back, people will need to login with Twitch and will then create a new account.
