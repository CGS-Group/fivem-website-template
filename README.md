<div align="center">

# FiveM Website Template

**A ready-to-use website for your FiveM server, with its own admin panel and Discord login.**
One Docker container, one port, zero required configuration.

English · [Français](README.fr.md)

![Home page of the demo site](docs/images/home.webp)

</div>

## Table of contents

- [What it is](#what-it-is)
- [Why BrawlingBlock?](#why-brawlingblock)
- [Features](#features)
- [Quick start (1 command)](#quick-start-1-command)
- [Install on a VPS with HTTPS](#install-on-a-vps-with-https)
- [Other hosting options](#other-hosting-options)
- [Create the Discord application](#create-the-discord-application)
- [First launch and setup code](#first-launch-and-setup-code)
- [Customize your site](#customize-your-site)
- [Replace the Rockstar images](#replace-the-rockstar-images)
- [Update](#update)
- [Backup and restore](#backup-and-restore)
- [Environment variables](#environment-variables)
- [Local development](#local-development)
- [Security](#security)
- [License and credits](#license-and-credits)

## What it is

A complete website for a FiveM roleplay server:

- a fast **public site** (home page, rules, legal pages), rendered on the server for good SEO;
- an **admin panel** at `/admin` to edit every text, image and page from your browser, without touching the code;
- a **Discord login** for your staff, set up in a few clicks by a guided wizard at `/setup`.

Everything runs in **one Node.js application** with an embedded SQLite database: no external database, no Redis, no separate front-end and back-end to host.

> The demo content and the admin panel are currently in **French**. Every public text can be rewritten from the admin panel.

## Why BrawlingBlock?

This site was built for **BrawlingBlock**, the prison roleplay FiveM server we ran at CGS. Rather than shipping an empty skeleton, we publish it **exactly as it was in production**: same design, same sections, real texts, real FAQ. You get a concrete, working example on the first start.

Make it yours from the admin panel: server name, logo, texts, images, Discord link, FiveM server code, social links, rules and legal pages. Nothing in the code is tied to BrawlingBlock.

## Features

<img src="docs/images/admin-editor.webp" alt="Admin panel: editing the home banner with a live preview" width="100%">

- **Visual editing of each home section** (navigation bar, banner, highlights, story, gallery, FAQ, footer…): drafts, live desktop/mobile preview, one-click publish, version history and restore.
- **Server rules**: categories and pages with a rich text editor, revisions and restore.
- **Legal pages** (terms, legal notice, privacy policy) with variables (`{{contact}}`, `{{domaine}}`).
- **Media library**: uploads converted to WebP, metadata stripped.
- **Discord login and roles**: owner, administrators, editors; optional mapping from your Discord server roles.
- **Activity log** of every change.
- **Live FiveM status** (players online) and **Discord member count**, fetched by the server and cached.
- **SEO**: server-side rendering, sitemap, robots.txt, Open Graph, structured data (JSON-LD, FAQ).
- **Performance**: responsive AVIF/WebP images, pre-compressed assets, 60 s page cache cleared on publish.
- **Security**: strict CSP, CSRF protection, rate limiting, sanitized rich text, non-root Docker image (see [SECURITY.md](SECURITY.md)).
- **Automatic database backups** before each migration.

![Gallery section of the demo site](docs/images/home-gallery.webp)

## Quick start (1 command)

With [Docker](https://docs.docker.com/get-docker/) installed:

```sh
docker run -d --name fivem-website -p 127.0.0.1:3000:3000 -v fwt-data:/data ghcr.io/cgs-group/fivem-website-template:latest
```

Open <http://localhost:3000>: the demo site is already there. Then go to <http://localhost:3000/setup> and follow the wizard (see [First launch](#first-launch-and-setup-code)).

The port is published on this machine only (`127.0.0.1`), to try the site locally. For a public server, use the [VPS install with HTTPS](#install-on-a-vps-with-https) or [`docker-compose.caddy.yml`](docker-compose.caddy.yml): the site is then served over HTTPS only.

Prefer Docker Compose? Download [`docker-compose.yml`](docker-compose.yml) and run `docker compose up -d`.

## Install on a VPS with HTTPS

On a fresh **Debian or Ubuntu** server, with a domain name pointing to it (DNS `A` record) and ports 80/443 open:

```sh
curl -fsSL https://raw.githubusercontent.com/CGS-Group/fivem-website-template/main/install.sh -o install.sh
sudo bash install.sh play.my-server.com
```

The script installs Docker if needed (official script from get.docker.com), writes a Compose file with [Caddy](https://caddyserver.com/) for automatic HTTPS in `/opt/fivem-website-template`, starts everything and prints your **setup code**. Running it again is safe (to change the domain or update). Details: [docs/deploy/vps.md](docs/deploy/vps.md).

Already have Docker? Use [`docker-compose.caddy.yml`](docker-compose.caddy.yml):

```sh
DOMAIN=play.my-server.com docker compose -f docker-compose.caddy.yml up -d
```

## Other hosting options

| Platform | Guide |
| --- | --- |
| Dokploy | [docs/deploy/dokploy.md](docs/deploy/dokploy.md) |
| Coolify | [docs/deploy/coolify.md](docs/deploy/coolify.md) |
| Pterodactyl (egg provided) | [docs/deploy/pterodactyl.md](docs/deploy/pterodactyl.md) |
| Railway | [docs/deploy/railway.md](docs/deploy/railway.md) |
| VPS with `install.sh` | [docs/deploy/vps.md](docs/deploy/vps.md) |
| Behind your own nginx / Traefik | [docs/deploy/reverse-proxy.md](docs/deploy/reverse-proxy.md) |

The image is published for **amd64 and arm64** (works on Raspberry Pi 4/5 and ARM cloud servers).

## Create the Discord application

The admin panel uses "Login with Discord". You need a (free) Discord application; no bot is required.

1. Go to the [Discord Developer Portal](https://discord.com/developers/applications) and click **New Application**. Give it a name (for example your server name) and accept the terms.
2. Open the **OAuth2** tab. Under **Redirects**, click **Add Redirect** and paste the **redirect URL shown by the `/setup` wizard**, exactly as displayed, for example:
   `https://play.my-server.com/api/auth/callback/discord`
   Then click **Save Changes**.
3. On the same tab, copy the **Client ID**, then click **Reset Secret** and copy the **Client Secret**.
4. Paste both into step 2 of the `/setup` wizard. The secret is stored encrypted in the database.

The redirect URL must match your site address **character for character** (`https`, domain, no trailing slash). If you later change your domain, add the new redirect URL in the Discord portal and update the address in **Admin › Site settings** (owner only).

## First launch and setup code

1. Start the site, then open `/setup` (for example `https://play.my-server.com/setup`).
2. Enter the **setup code**. It is printed in the server logs on every start until the setup is done:
   ```sh
   docker logs fivem-website          # docker run
   docker compose logs site           # docker compose / install.sh
   ```
   Look for the line `Code d'installation : XXXX-XXXX`. The code proves you control the server, so nobody else can take over a freshly deployed site.
3. Create the Discord application (see above) and paste its Client ID and Secret.
4. Click **Log in with Discord**: your account becomes the site **owner**.

After that, `/setup` is closed for good and the admin panel is at `/admin`.

**Site address.** The address you use during the setup (for example `https://play.my-server.com`) is saved and used from then on for absolute links, the sitemap and the Discord redirect URL. So run the wizard from your final address (your domain in HTTPS, not the server IP). The owner can change it later in **Admin › Site settings** (then keep using the admin panel from the new address), unless `SITE_URL` is set (the variable always wins, and lets you take back control after a wrong address).

## Customize your site

### From the admin panel (no code)

Start with **Admin › Site settings**: server name, logo, favicon, Discord invite, social links, contact e-mail, FiveM server code (`cfx.re/join/xxxxxx`), SEO texts and share image. Then edit each section of the home page, the rules and the legal pages. Every change is a draft until you click **Publish**; previous versions can be restored.

Users who log in with Discord have no access until you give them a role in **Admin › Users** (editor or administrator), or list them in `ADMIN_DISCORD_IDS`, or map a Discord server role (`DISCORD_GUILD_ID` + `DISCORD_ADMIN_ROLE_ID` / `DISCORD_EDITOR_ROLE_ID`).

### In the code

| What | Where |
| --- | --- |
| Home page sections (React components) | `src/components/` (`Hero.tsx`, `Features.tsx`, `Gallery.tsx`, `FAQ.tsx`…) |
| Pages (rules, legal pages, 404) | `src/pages/` |
| Editable fields of each section (what the admin shows) | `src/content/schemas.ts` |
| Default content, shown until a section is published | `src/content/defaults.ts` |
| Demo values (domain, host, FiveM code) | `src/content/demo.ts` |
| Colors and fonts | `src/theme.css`, `src/fonts/` |
| Built-in images | `src/assets/` (responsive AVIF/WebP variants are generated at build time) |
| Favicons, share image | `public/` |
| Admin panel | `src/admin/`, shared UI components in `src/ui/` |
| Server (Hono: rendering, API, auth) | `server/` |
| Database schema and migrations (Prisma, SQLite) | `prisma/` |

After changing the code, build your own image (`docker build -t my-site .`) or run it with Node (see [Local development](#local-development)).

## Replace the Rockstar images

The game images in `src/assets/` come from the **Rockstar Games press kit** (Grand Theft Auto VI). They belong to Rockstar Games / Take-Two Interactive and are **not covered by this repository's license**: they are only here to show what the site looks like. **Replace them with your own visuals** before putting your server's site online:

- the easy way: upload your images in **Admin › Media** and pick them in each section;
- or replace the files in `src/assets/` (same names) and rebuild.

The BrawlingBlock logo (`src/assets/logosf.png`) and the share image (`public/og-image.jpg`) should be replaced too. See [NOTICE.md](NOTICE.md).

## Update

```sh
docker compose pull && docker compose up -d        # Compose or install.sh (from /opt/fivem-website-template)
```

With `docker run`: `docker pull ghcr.io/cgs-group/fivem-website-template:latest`, then remove and recreate the container with the same volume. Your content is kept: it lives in the `/data` volume. On start, the database is **backed up automatically** (`/data/backups`, last 5 kept) before migrations are applied.

To pin a version instead of `latest`, use a tag such as `ghcr.io/cgs-group/fivem-website-template:1.0.0` (see [releases](https://github.com/CGS-Group/fivem-website-template/releases) and the [CHANGELOG](CHANGELOG.md)). Pre-releases (`1.2.0-rc.1`) never become `latest`.

To check that an image was built by this repository's release workflow (signed build provenance, for releases published after 1.0.2), with the [GitHub CLI](https://cli.github.com/):

```sh
gh attestation verify oci://ghcr.io/cgs-group/fivem-website-template:latest \
  --repo CGS-Group/fivem-website-template \
  --signer-workflow CGS-Group/fivem-website-template/.github/workflows/release.yml
```

Version 1.1.0 may have no attestation: its signature failed during an outage of the Sigstore transparency log. Use a later version if you require one.

## Backup and restore

The `/data` volume holds **everything**: database (`app.db`), uploaded images (`uploads/`), generated secrets (`secrets.json`) and automatic backups (`backups/`). Back it up regularly, **off the server**, and keep backups private (`secrets.json` can sign sessions).

Find the volume name with `docker volume ls` (for example `fwt-data`, or `fivem-website-template_fwt-data` with Compose). Then:

```sh
# Backup (stop the site for a consistent copy)
docker compose stop site
docker run --rm -v fivem-website-template_fwt-data:/data -v "$PWD":/backup alpine \
  tar czf /backup/fwt-backup-$(date +%F).tar.gz -C /data .
docker compose start site

# Restore
docker compose stop site
docker run --rm -v fivem-website-template_fwt-data:/data -v "$PWD":/backup alpine \
  sh -c 'rm -rf /data/* && tar xzf /backup/fwt-backup-2026-12-06.tar.gz -C /data'
docker compose start site
```

To roll back the database only, stop the site and copy one of `/data/backups/app-*.db` over `/data/app.db`.

## Environment variables

**All optional.** Without any, the site starts with the demo content and the `/setup` wizard does the rest. Full list with comments: [`.env.example`](.env.example).

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | Listening port |
| `HOST` | `0.0.0.0` | Listening interface |
| `DATA_DIR` | `./data` (`/data` in Docker) | Database, uploads, backups, secrets |
| `DATABASE_URL` | `file:<DATA_DIR>/app.db` | SQLite database file |
| `SITE_URL` | address used during setup | Public address (canonical links, sitemap, Discord redirect URL); always wins |
| `TRUST_PROXY` | off | `1` behind a trusted reverse proxy only (reads `X-Forwarded-*`) |
| `AUTH_SECRET` | generated in `DATA_DIR` | Session signing and encryption secret (32+ random characters, e.g. `openssl rand -base64 32`) |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | entered in `/setup` | Discord application (both or neither) |
| `ADMIN_DISCORD_IDS` | none | Discord user IDs of administrators, comma-separated |
| `DISCORD_GUILD_ID` | none | Discord server whose roles grant access |
| `DISCORD_ADMIN_ROLE_ID`, `DISCORD_EDITOR_ROLE_ID` | none | Roles of that server mapped to admin / editor |
| `FIVEM_SERVER_CODE` | value from the settings | cfx.re code for the "Play" buttons and live status |
| `UPLOAD_MAX_MB` | `8` | Maximum upload size (images are also limited to 25 megapixels) |

## Local development

Requirements: **Node.js 24** and npm.

```sh
git clone https://github.com/CGS-Group/fivem-website-template.git
cd fivem-website-template
npm install
npm run dev          # http://localhost:3000 (Vite + server, hot reload)
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server with hot reload |
| `npm run build` | Production build (client + server) |
| `npm start` | Runs the production build (zero variables needed) |
| `npm test` | Server tests (Vitest) |
| `npm run typecheck` | TypeScript check |
| `cd tools/e2e && npm run admin-e2e` | Admin panel end-to-end run (Playwright, see below) |

Local data goes to `./data` (git-ignored).

`tools/e2e` holds the end-to-end run of the admin panel. It has its own `package.json` (Playwright only), so the app itself does not depend on it. It starts the production build on a free port with a temporary `DATA_DIR`, signs in as a simulated OWNER (test mode only, `NODE_ENV=test`), then edits and publishes the banner title and checks it on the public site, restores a version, uploads an image and checks it is served as WebP, saves the site address, creates and publishes a rules page, and fails on any browser console error. It writes no screenshots.

```sh
npm run build
cd tools/e2e
npm install
npx playwright install chromium
npm run admin-e2e
```

Contributions are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).

## Security

Deployment advice (HTTPS, `TRUST_PROXY`, backups) and how to report a vulnerability privately: [SECURITY.md](SECURITY.md).

## License and credits

- Code: [MIT License with the Commons Clause](LICENSE), © 2026 CGS Group. In short:
  - **allowed**: use it for your own server (even if your server earns money, e.g. a shop), modify it as you like, share your modified version for free;
  - **required**: keep the notice saying the original template is owned by CGS Group, with a link to this repository;
  - **forbidden**: selling the template or a service built on it (paid copies, paid installation, paid hosting of the site for others).
- Images from the Rockstar Games press kit: **not covered** by the license, see [NOTICE.md](NOTICE.md).
- Fonts: Bebas Neue and DM Sans, under the SIL Open Font License (`src/fonts/`).

Made by **[CGS](https://github.com/CGS-Group)**, the team behind BrawlingBlock. If this template helps your server, a star on the repository is appreciated.
