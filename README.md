# forsenwiki

## Developing

Don't have Postgres installed locally? Skip this and use the dockerfile.

- Install dependencies with `npm install`.
- Copy `.env.development.example` to a new file named `.env` and change the content accordingly.
- Run migrations & init seed `npm run prisma:migrate-dev && npm run prisma:generate && npm run prisma:seed`
- Start a dev server:

  ```bash
  npm run dev

  # or start the server and open the app in a new browser tab
  npm run dev -- --open
  ```

### Twitch console

- Add `http://localhost:5173/auth/callback/twitch` to make "Login" work when not using Dockerfile.
- Add `http://localhost:3000/auth/callback/twitch` to make "Login" work when using Dockerfile.

### Dockerfile

- Compose up, and visit `http://localhost:3000`.
- When updating frontend code, stop the service and then delete the sveltekit container and the sveltekit image and regenerate it with compose up.

#### Uploads mock

Uploads go to a local S3 mock ([S3Mock](https://github.com/adobe/S3Mock)) instead of Cloudflare R2. Start it with `podman compose up -d s3mock` (or `docker compose`). The `CLOUDFLARE_R2_*`, `PUBLIC_STATIC_DOMAIN` and `PUBLIC_CLOUDFLARE_IMAGES` values in `.env.development` point to it. **Note:** s3mock images are served at their original size.

## Deploying

One copy of this repository can run several wikis. Each has its own settings, database, statistics and containers. Caddy runs separately, because it can also serve other sites on the same server. The commands below expect [caddy-wiki-farm](https://github.com/Remahy/caddy-wiki-farm) to run in a folder named `caddy`, next to this one.

This example adds `example.wiki`. Every wiki is added the same way.

1. Point `example.wiki`, `www.example.wiki` and `stats.example.wiki` at the server.
2. `./wiki examplewiki new example.wiki`. This creates `wikis/examplewiki.env` with new passwords, and `conf/sites/examplewiki.caddy` in the folder of caddy. Only the server uses the name, visitors never see it.
3. In `wikis/examplewiki.env`, fill in what is empty, unless it's marked as optional. Every wiki needs its own upload bucket, or [stores its files on KappaWiki](#storing-files-on-kappawiki).
4. `./wiki examplewiki up -d --build`
5. In the folder of caddy: `./reload`
6. For "Popular articles": open `https://stats.example.wiki` and create an account. Do this right away, the page is open to anyone until then. Create an API key there that can record pageviews and read statistics, put it in `GOATCOUNTER_API_KEY`, and repeat step 4.

`./wiki examplewiki` takes the same commands as `docker compose`, for example `./wiki examplewiki logs sveltekit`. With `./wiki all`, the command runs for every wiki.

`./wiki examplewiki backup` saves the database to a file in your home folder. It has personal data in it, so delete it when you no longer need it.

To update, run `git pull` and `./wiki all up -d --build`. Migrations run when a site starts. After changing only a wiki's settings, `./wiki examplewiki up -d` is enough.

A wiki with different code can have its own copy of this repository, or be something else entirely. It only needs a place in Caddy.

### Storing files on KappaWiki

Wikis that use [KappaWiki](https://github.com/Remahy/kappawiki) for logins can also store their files there, instead of in a bucket of their own. A file that several wikis use is then only stored once.

1. In the wiki's settings, leave the `CLOUDFLARE_R2_*` settings empty, and set `PUBLIC_STATIC_DOMAIN` to the `STATIC_DOMAIN` of KappaWiki.
2. Allow uploads from the wiki's address, see "Storing files" in KappaWiki's [README](https://github.com/Remahy/kappawiki#storing-files).

This is for new wikis. Files from a wiki's own bucket aren't copied to KappaWiki.
