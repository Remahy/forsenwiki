# KappaWiki migration

Moves logins from Twitch to KappaWiki, and then the files.

## Pre-launch

1. [ ] Leave `AUTH_KAPPA_ID` and `AUTH_KAPPA_SECRET` empty in `.env`, they turn on the new login.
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
AUTH_KAPPA_ISSUER=https://kappa.wiki/api/auth
```

3. [ ] docker compose exec -T postgres pg_dump -U postgres forsenwiki > ~/db_backup.sql

Caddy moves to its own folder, so that it can serve other wikis and sites too. All steps use the project name `forsenwiki`, which has the database. If `docker compose ls` shows another name, use that one instead, also in `conf/sites/forsenwiki.caddy`.

4. [ ] git clone https://github.com/Remahy/caddy-wiki-farm.git caddy, next to forsenwiki.
5. [ ] In the folder of caddy: docker compose build && docker compose create
6. [ ] Copy the certificates: docker run --rm -v forsenwiki_caddy_data:/from -v caddy_data:/to alpine cp -a /from/. /to
7. [ ] In the folder of forsenwiki: cp Caddyfile ~/Caddyfile.old && git pull
8. [ ] mv .env wikis/forsenwiki.env
9. [ ] ./wiki forsenwiki build
10. [ ] docker stop forsenwiki-caddy-1. The site is down from here until step 12 is done.
11. [ ] In the folder of caddy: docker compose up -d. If it doesn't start, bring the old one back:
    - In the folder of caddy: docker compose stop
    - In the folder of forsenwiki: cp ~/Caddyfile.old Caddyfile && docker start forsenwiki-caddy-1
12. [ ] In the folder of forsenwiki: ./wiki forsenwiki up -d --remove-orphans
13. [ ] Check that the notice shows, and that logging in with Twitch still works.
14. [ ] Clean up, once everything has worked for a few days:
    - DELETE ~/db_backup.sql, ~/Caddyfile.old, the folder `forsen-wiki-logs`, and the `VITE_*` lines in `wikis/forsenwiki.env`.
    - docker volume rm forsenwiki_caddy_data forsenwiki_caddy_config
    - docker network rm prisma-network kappawiki

## Launching KappaWiki

Don't share the address yet, the new privacy policy hasn't started.

1. [ ] Point kappa.wiki at the server, the same way as forsen.wiki.
2. [ ] Create an application at https://dev.twitch.tv/console with the redirect URL `https://kappa.wiki/api/auth/callback/twitch`. Keep the old one of forsen.wiki.
3. [ ] git clone https://github.com/Remahy/kappawiki.git, next to forsenwiki.
4. [ ] In the folder of kappawiki: ./setup kappa.wiki
5. [ ] Fill in the two `TWITCH_*` settings in `.env`. Leave the settings for files empty, they come in "Moving the files".
6. [ ] docker compose up -d --build
7. [ ] In the folder of caddy: ./reload
8. [ ] Log in at https://kappa.wiki.
9. [ ] In the folder of kappawiki: docker compose exec kappawiki npm run make-admin [your-twitch-id]
10. [ ] Check that https://kappa.wiki/bans opens.
11. [ ] docker compose exec kappawiki npm run register-wikis
12. [ ] Keep the three `AUTH_KAPPA_*` lines somewhere safe. The secret is only shown once. Don't put them in `wikis/forsenwiki.env` yet.
13. [ ] Check that both sites can reach each other. Both have to print 200:

```sh
# In the folder of forsenwiki
./wiki forsenwiki exec sveltekit node -e "fetch('https://kappa.wiki/api/auth/.well-known/openid-configuration').then((r) => console.log(r.status))"

# In the folder of kappawiki
docker compose exec kappawiki node -e "fetch('https://forsen.wiki').then((r) => console.log(r.status))"
```

## Testing KappaWiki migration

On your own computer, with a copy of the live database.

**Never use the live `CLOUDFLARE_*` values or `ACTIVITY_WEBHOOK_URLS` here.** The copy could delete real files or post to Discord. Keep the ones from `.env.development.example`.

1. [ ] On the server: ./wiki forsenwiki backup
2. [ ] Copy the file to your computer as ~/db_backup.sql, and delete it on the server.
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

1. [ ] ./wiki forsenwiki backup
2. [ ] Put the three `AUTH_KAPPA_*` lines in `wikis/forsenwiki.env`.
3. [ ] ./wiki forsenwiki up -d sveltekit
4. [ ] Log in, and check that you still have your old account and can save an edit.
5. [ ] Log out on https://kappa.wiki, and check that you are logged out here.
6. [ ] Ask a moderator to log in and save an edit too.
7. [ ] Remove the notice, and deploy.
8. [ ] DELETE the backup, once everything has worked for a few days.

## Moving the files

Do this once the new login has worked for a few days. The files stay in the same bucket, KappaWiki gets its own keys for it and a list of the files.

No other wiki can store its files on KappaWiki before this is done. Until then, forsen.wiki doesn't know which files other wikis use, and could delete them.

1. [ ] On Cloudflare, create a token for the bucket: R2 > Overview > API Tokens > Manage. Choose "Object Read & Write", only for the bucket of forsen.wiki.
2. [ ] Create another API token that only has the Cache Purge permission for kappa.wiki.
3. [ ] In the folder of kappawiki, fill in `.env`:

```
CLOUDFLARE_R2_ENDPOINT=[same as in wikis/forsenwiki.env]
CLOUDFLARE_R2_BUCKET_NAME=[same as in wikis/forsenwiki.env]
CLOUDFLARE_R2_ACCESS_KEY_ID=[from step 1]
CLOUDFLARE_R2_SECRET_ACCESS_KEY=[from step 1]
STATIC_DOMAIN=https://cdn.kappa.wiki
CLOUDFLARE_API_TOKEN=[from step 2]
CLOUDFLARE_ZONE_ID=[of kappa.wiki, not forsen.wiki]
```

4. [ ] docker compose up -d
5. [ ] Check that https://kappa.wiki/api/files/limits shows the upload limits.
6. [ ] In `wikis/forsenwiki.env`, empty the four `CLOUDFLARE_R2_*` settings, but keep a copy. Leave the other two `CLOUDFLARE_*` settings, they are for the pages of forsen.wiki.
7. [ ] In the folder of forsenwiki: ./wiki forsenwiki up -d sveltekit
8. [ ] ./wiki forsenwiki logs -f sveltekit, and wait for "Sent the list of ... files." KappaWiki reads every file the first time, so this can take a while. If it fails, it tries again after an hour. If many files are missing from storage, go back and check the bucket name.
9. [ ] Upload an image, and check that it shows on https://kappa.wiki/files.
10. [ ] Open the image's address, delete the image on https://kappa.wiki/blocked-files, and check that the address stops working.
11. [ ] DELETE the old R2 token of forsen.wiki on Cloudflare and the copy of its settings, once everything has worked for a few days.

New wikis can store their files on KappaWiki now, see "Storing files on KappaWiki" in the [README](README.md#storing-files-on-kappawiki).

## Going back

### Files

Only works while no other wiki stores its files on KappaWiki.

1. Put the four `CLOUDFLARE_R2_*` settings back in `wikis/forsenwiki.env`.
2. ./wiki forsenwiki up -d sveltekit

### Logins

If the files have moved, move them back first. Without KappaWiki's login, uploads are off.

1. Empty `AUTH_KAPPA_ID` and `AUTH_KAPPA_SECRET` in `wikis/forsenwiki.env`, but keep a copy.
2. ./wiki forsenwiki up -d sveltekit

KappaWiki accounts can't be used again if we go back, people will need to login with Twitch and will then create a new account.
