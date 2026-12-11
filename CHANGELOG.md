# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Security

- Roles: a role removed from `ADMIN_DISCORD_IDS` or on the Discord server no longer stays active. Roles are recomputed at every server start (without any automatic source, the effective role is the one given in the admin panel); sessions now have an absolute lifetime (7 days, 24 hours when the role comes from the Discord server roles) and are never extended; sessions are closed whenever an account's role goes down (admin panel, login or startup). An owner's demotion now takes effect immediately on the sessions even for a role coming from the Discord server roles (the saved roles are cleared); it is not permanent, since the roles are read again at the next login: for a permanent removal, remove the role on Discord (the API response and the admin screen say so); an account listed in `ADMIN_DISCORD_IDS` cannot be demoted from the admin panel and the error says to remove it from the variable. An ADMIN trying to lower a role that comes from the Discord server roles gets a clear error instead of a success without effect.
- Site address: only the owner can change it (an ADMIN could switch the site to an origin they control and lock the owner out). The admin screen asks for confirmation before saving an address other than the one in use; `SITE_URL` still wins and lets you take back control.
- Recovery mode: after an `AUTH_SECRET` change or the loss of `secrets.json`, the Discord application secret can no longer be decrypted. The server now prints a recovery code in its logs and reopens only the "Discord application" step of `/setup` (no owner claim, no address). After the re-entry it stays open until a Discord login succeeds (a wrong entry can be corrected), then closes.
- Rules: `/reglement/<category>` and `/reglement/<category>/<page>` answer 404 when the published category or page does not exist, so made-up addresses no longer evict real pages from the page cache. Page addresses that are not canonical (uppercase letters, trailing or doubled slashes) are redirected (301) to their canonical form, without rendering or caching. Reading the Discord roles at login: an outage (rate limit, server error, timeout) keeps the roles already saved instead of removing them; redirects are refused and the response size is capped.
- Content links: one shared rule for writing and rendering the rules and legal pages. A relative link can no longer contain `\`, spaces or control characters, nor start with `//`. Invalid links already saved are rendered as plain text (a legal page no longer fails to render).
- An ADMIN can no longer give a manual role that would make an account's effective role ADMIN.
- `GET /api/auth/get-session` is no longer exposed (unused, it returned the session token to page scripts).
- Simulated test login: the return address is limited to paths of the site.
- Image publishing: the release workflow only publishes a semver tag (`v1.2.3`, `v1.2.3-rc.1`) whose commit is on `main`, matches the `package.json` version and passed the CI; a tag such as `vtest` publishes nothing. Tags are only set after a maintainer approves the `release` environment. `latest` follows stable versions only: a pre-release never moves it, nor does an older version. The manual run (`workflow_dispatch`) is removed.
- Image build: no more emulation (QEMU): each architecture is built on a native runner and pushed by digest, then a final step assembles the multi-architecture manifest. BuildKit, the Dockerfile frontend and the SBOM scanner are pinned by digest (`.github/buildkit/Dockerfile`, kept up to date by Dependabot); the CI runs the exact release build, without pushing. The image now carries a signed build provenance attestation (`gh attestation verify`, see the README).

## [1.0.2] - 2026-12-06

### Changed

- Dependencies: better-sqlite3 13 (bundled prebuilt binaries, no compilation at install), TypeScript 7. @types/node stays on 24, matching the Node.js version of the Docker image (Dependabot no longer proposes its major updates). Prisma's SQLite adapter now shares the project's better-sqlite3 (a single copy, through `overrides`).
- Docker image: no build tools (Python, make, g++) in any stage; only the target platform's better-sqlite3 binary is kept.

## [1.0.1] - 2026-12-06

### Changed

- The web app manifest `theme_color` now matches the pages (`#0A0A0B`).
- `tsconfig.node.json` merged into `tsconfig.json`; the pre-commit hook is documented in CONTRIBUTING.

### Removed

- The unused "Shop" field of the site settings (`reglages.boutique`): nothing read it. Settings already saved with it stay valid, the key is ignored. The footer "Boutique" link is unchanged.
- Two unused admin routes returning the detail of a single revision (content and rules). Listing and restoring revisions still work.
- Dead code: unused exports and types, unused component props and variants, unused CSS utilities, variables and rules.
- Development tools no longer used (visual comparison, performance scripts, forbidden-text check); only the admin end-to-end test remains, in `tools/e2e`.

## [1.0.0] - 2026-12-06

First public release.

### Added

- Public website of BrawlingBlock, shipped as a real-world example: home page (banner, highlights, story, legal and inmate sides, activities, gallery, call to action, FAQ), rules, legal pages, 404. Server-side rendering with a 60 s cache cleared on publish.
- Admin panel at `/admin`: visual editing of every section with drafts, live desktop/mobile preview, publish, version history and restore; rules with revisions; legal pages; media library (WebP conversion); users and roles; activity log; site address setting.
- Discord login (better-auth) with owner, administrator and editor roles, from the admin panel, `ADMIN_DISCORD_IDS` or Discord server roles.
- `/setup` wizard: setup code printed in the logs, Discord application entered from the browser (secret encrypted), first owner, public address saved at install time.
- Live FiveM server status and Discord member count, fetched by the server with bounded, cached requests.
- SEO: sitemap, robots.txt, Open Graph, JSON-LD (including FAQ).
- Security: strict CSP, CSRF and origin checks, rate limits, sanitized rich text, upload checks, security headers.
- SQLite database (Prisma 7) with automatic backup before migrations; secrets generated in the data folder.
- Single multi-architecture Docker image (amd64, arm64) on GHCR, running as a non-root user, with health check.
- `docker-compose.yml`, `docker-compose.caddy.yml` (automatic HTTPS), `install.sh` for Debian/Ubuntu VPS, guides for Dokploy, Coolify, Pterodactyl (egg), Railway and existing reverse proxies.
- Documentation in English and French, CI (typecheck, tests, build, secret scan, audit, Docker smoke test) and Dependabot.

[1.0.2]: https://github.com/CGS-Group/fivem-website-template/releases/tag/v1.0.2
[1.0.1]: https://github.com/CGS-Group/fivem-website-template/releases/tag/v1.0.1
[1.0.0]: https://github.com/CGS-Group/fivem-website-template/releases/tag/v1.0.0
