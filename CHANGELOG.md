# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.1.2] - 2026-12-11

### Security

- `AUTH_SECRET`: the warning about a trivial value no longer fires for long random secrets made of digits only. It now flags a value (32 characters or more: a shorter one is refused at startup, as before) with fewer than 4 distinct characters, a short repeated pattern, a sequence (`abcd…`, `1234…`), blocks of a repeated character (`aaaabbbb…`) or an example value (`change-me`, `dev-secret`, `do-not-use`…).
- Image publishing: a version tag is taken as absent from the registry only when the error is exactly a missing manifest for that tag (`<image>:<version>: not found` or `manifest unknown`); any other error (authorization, network, another reference) stops the release before any tag is set. The values checked by the workflows and release scripts (digests, pinned image references, commit, repository) are validated as a whole: a value on several lines is refused (two `FROM` lines with the same name in `.github/buildkit/Dockerfile` were accepted).
- Image publishing: the `attester` job no longer has the `contents: read` permission (it reads nothing from the repository).

### Changed

- Compose files (`docker-compose.yml`, `docker-compose.caddy.yml`, the one written by `install.sh`): `/tmp` is limited to 64 MB (it could grow to half of the host memory). The server writes nothing there itself: uploads are processed in memory. SECURITY.md says that `DATA_DIR` and the database must stay under `/data` with these files.
- Image publishing: the image digests passed from the build jobs to `publier` are kept 7 days (was 1), so `publier` can still be approved or re-run after a day.

## [1.1.1] - 2026-12-11

### Fixed

- Image publishing: the build provenance is signed in its own job (`attester`), after the tags are set, with up to three attempts a few minutes apart. When the Sigstore transparency log is down, *Re-run failed jobs* now runs the signature alone: no new approval, and the tags are not set again (at the 1.1.0 release, re-running the failed job set the tags again on a new index, with another digest).
- Image publishing: the multi-architecture index is reproducible. Its annotations (including `org.opencontainers.image.created`, now the date of the tagged commit instead of the time of the job) come from the tagged commit only, so setting the tags again for the same version gives the same digest. A version tag that already points to another content is never moved: the release stops instead. The CI assembles the index twice against a local registry and checks both digests match.
- Version 1.1.0 may have no build provenance attestation: its signature failed during a Sigstore outage (see the README).
- `.env.example`: with the provided Compose files (read-only root filesystem), only `/data` and `/tmp` are writable, so `DATA_DIR` must stay under `/data`.

## [1.1.0] - 2026-12-11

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
- Image build: no more emulation (QEMU): each architecture is built on a native runner and pushed by digest, then a final step assembles the multi-architecture manifest. BuildKit, the Dockerfile frontend and the SBOM scanner are pinned by digest (`.github/buildkit/Dockerfile`, kept up to date by Dependabot); the CI runs the exact release build, without pushing. Published images now carry a signed build provenance attestation (`gh attestation verify`, see the README); the 1.1.0 image itself may have none (see 1.1.1).
- Rate limits: an IPv6 address now counts by its /64 prefix and an IPv4-mapped address as its IPv4 address (a single subscriber often holds a whole /64); the same normalized address is passed to better-auth and kept in sessions. A port or brackets around the address are ignored. The rate limiter's table is capped at 50,000 entries (expired windows are evicted first).
- Image uploads: at most 25 megapixels (was 50; a larger image gets a clear 413 error instead of "unreadable image"), one image processed at a time in the server (a few uploads wait their turn; beyond that the server answers 503 with `Retry-After`, which does not count against the account's upload limit), sharp on a single thread without cache. Produced images are unchanged.
- Session secret: the server now warns (and deletes nothing) when `secrets.json` still holds an `authSecret` different from `AUTH_SECRET`, when it falls back to the file secret after `AUTH_SECRET` was provided by the environment, and, loudly, when a new secret is generated while the database already holds an installation (with the way out: recovery mode).
- Data folder: at startup, `DATA_DIR` is set to 700 and `app.db`, `app.db-wal`, `app.db-shm` to 600, even if the folder already existed (a warning only if the volume refuses it).
- Accounts: the owner can delete an account in **Admin › Users** (not their own, not another owner); its sessions and Discord link are deleted, and the activity log keeps the deletion without the account's name. The account gets its role back if it logs in again while still listed in `ADMIN_DISCORD_IDS` or holding a configured Discord role. Expired sessions are purged at startup and once a day. SECURITY.md lists the data kept.
- Dependencies: `.npmrc` with `strict-allow-scripts=true` (an install script not reviewed in `allowScripts` makes the install fail; used by the Docker build too) and `min-release-age=7`; Dependabot waits 7 days before proposing a new version (14 for an npm major).
- Encrypted values: decryption now requires a 16-byte AES-GCM authentication tag and a 12-byte IV (a truncated tag was accepted).
- `AUTH_SECRET`: a trivial value set in the environment (few distinct characters, a repeated pattern or a sequence) now logs a strong warning at every start, without the secret; it still starts, so that an update breaks no installation. The docs suggest `openssl rand -base64 32`.
- Files created by the server are private (`umask 077` at startup, before the backup and the migrations). Expired better-auth verifications (unfinished OAuth states) are deleted with the daily session purge. `.zst` files of the build are never served as is, like `.br` and `.gz`.
- `.gitignore` and `.dockerignore`: `secrets.json`, SQLite databases, `backups/`, `uploads/`, `data` and `.env` are ignored in every folder (custom `DATA_DIR`).
- Compose files (`docker-compose.yml`, `docker-compose.caddy.yml`, the one written by `install.sh`): the site container runs with `no-new-privileges`, a read-only root filesystem (a `/tmp` in memory) and every capability dropped except `CHOWN`, `DAC_OVERRIDE`, `FOWNER`, `SETUID` and `SETGID`, needed by the entrypoint as root; the server process has none. The CI starts the image with exactly these options (fresh volume, restart, files owned by root, host folder owned by root, no network) and checks that each capability is needed.
- Caddy image pinned by version and digest (`caddy:2.11.9@sha256:…`) in `docker-compose.caddy.yml` and in the compose written by `install.sh`; Dependabot follows it (`docker-compose` ecosystem) and a test fails if the two copies differ.
- CI: the gitleaks job also scans the commits of the pull request (or of the push), not only the files; `npm audit` also covers `tools/e2e`.

### Changed

- Quick start: `docker-compose.yml` and the `docker run` command of the README publish port 3000 on `127.0.0.1` only (local trial). For a public server, use `install.sh` or `docker-compose.caddy.yml` (automatic HTTPS). If you served the site on port 3000 from another machine with the previous `docker-compose.yml`, switch to one of those.
- `install.sh`: the generated `docker-compose.yml` loads `.env` (`env_file`), so variables added to `.env` reach the site and are kept when the script runs again; an existing `docker-compose.yml` that differs is kept as `docker-compose.yml.bak-<date>` (mode 600) before being rewritten, and the script says that the variables of its `environment:` block must be copied into `.env`. A domain containing a line break is refused.
- FiveM server code: one rule for the settings, `FIVEM_SERVER_CODE` and the live status (3 to 16 letters or digits), saved and read in lowercase. Codes of 3 or 11 to 16 characters, or saved with capital letters, now get the live status (they were accepted but never queried).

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

[1.1.2]: https://github.com/CGS-Group/fivem-website-template/releases/tag/v1.1.2
[1.1.1]: https://github.com/CGS-Group/fivem-website-template/releases/tag/v1.1.1
[1.1.0]: https://github.com/CGS-Group/fivem-website-template/releases/tag/v1.1.0
[1.0.2]: https://github.com/CGS-Group/fivem-website-template/releases/tag/v1.0.2
[1.0.1]: https://github.com/CGS-Group/fivem-website-template/releases/tag/v1.0.1
[1.0.0]: https://github.com/CGS-Group/fivem-website-template/releases/tag/v1.0.0
