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
2. Copy `.env.production.example` to `wikis/examplewiki.env` and fill it in. Use new passwords and secrets, and for now a different upload bucket for each wiki. The file's name has to be different from every other project on the server, and can't change later: the database belongs to it.
3. `./wiki examplewiki up -d --build`
4. In the folder of caddy, create `conf/sites/examplewiki.caddy`:

   ```
   www.example.wiki {
   	redir https://example.wiki{uri}
   }

   example.wiki {
   	import log examplewiki

   	# Comes from KappaWiki's server, which doesn't send an Origin. SvelteKit refuses forms without one.
   	request_header /backchannel-logout Origin https://{host}

   	reverse_proxy examplewiki-sveltekit
   }

   stats.example.wiki {
   	reverse_proxy examplewiki-goatcounter:8080
   }
   ```

5. Also there: `docker compose exec caddy caddy reload --config /etc/caddy/Caddyfile`
6. For "Popular articles": open `https://stats.example.wiki` and create an account. Do this right away, the page is open to anyone until then. Create an API key there that can record pageviews and read statistics, put it in `GOATCOUNTER_API_KEY`, and repeat step 3.

`./wiki examplewiki` takes the same commands as `docker compose`, for example `./wiki examplewiki logs sveltekit`. With `./wiki all`, the command runs for every wiki.

To update, run `git pull` and `./wiki all up -d --build`. Migrations run when a site starts. After changing only a wiki's settings, `./wiki examplewiki up -d` is enough.

A wiki with different code can have its own copy of this repository, or be something else entirely. It only needs a place in Caddy.
