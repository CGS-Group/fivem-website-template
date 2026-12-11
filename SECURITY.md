# Security

English · [Français](SECURITY.fr.md)

## Reporting a vulnerability

Please do **not** open a public issue for a security vulnerability.

Use GitHub's private reporting: the repository's **Security** tab, then **Report a vulnerability** ("Private vulnerability reporting"). Please include:

- the version (tag or commit) and how you deploy (Docker, Node, reverse proxy used);
- the steps to reproduce and the impact you observed;
- if possible, a suggested fix.

We acknowledge reports within 7 days and keep you informed until a fix is released. The vulnerability is then described in a GitHub security advisory, with credit to you if you wish.

## Supported versions

| Version | Security fixes |
| --- | --- |
| Latest release (`main` branch) | yes |
| Older versions | no: please update |

This is a self-hosted template: each operator applies updates (`docker compose pull && docker compose up -d`, or `git pull` and rebuild their own image).

## Deployment best practices

### HTTPS and public address

- Always serve the site over **HTTPS**, behind a proxy (Caddy, Traefik, nginx…) that handles the certificate. `install.sh` and `docker-compose.caddy.yml` do it for you.
- The public address of the site is **saved at install time**: the one you use for the `/setup` wizard (run it from your domain over HTTPS). From then on, canonical links, the sitemap, the Discord redirect URL and the origin check no longer use the `Host` header sent by the client. Only the OWNER can change it in the settings (an ADMIN cannot switch the site to an origin they control and lock the owner out); afterwards, writes are only accepted from the new address. **`SITE_URL`** (e.g. `https://my-server.com`), when set, always wins, and lets you take back control after a wrong address.
- Over HTTPS, session cookies are `Secure` (`__Secure-` prefix), `HttpOnly` and `SameSite=Lax`, and HSTS is sent (`max-age=31536000`). Add `includeSubDomains` or `preload` in your proxy only if your whole domain is served over HTTPS.

### Proxy and `TRUST_PROXY`

- Enable `TRUST_PROXY=1` only if the server is reachable **only** through your proxy (port 3000 not exposed publicly, or firewalled). Otherwise a client can forge its IP address and, during setup, the site address.
- With `TRUST_PROXY=1`, the IP used is the **last** value of `X-Forwarded-For` (the one added by your proxy). Configure the proxy to append or replace that header (default in Caddy and Traefik; with nginx: `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`).
- Behind several proxies (a CDN, then a local proxy), every request may seem to come from the same proxy: per-IP rate limits then apply to all visitors together.

### Installation

- The **setup code** is only printed in the server logs: do not share those logs until `/setup` is finished.
- Finish the setup right after the first start. Once the owner is set, `/setup` is gone for good, except for the recovery mode below (Discord application step only).
- Never set `NODE_ENV=test` in production (simulated login used by automated tests; it stays closed outside the loopback interface anyway).

### Data and backups

- The **`/data`** volume holds the whole state of the site: SQLite database (`app.db`), `secrets.json` (session secret and setup code), uploaded images (`uploads/`) and automatic backups (`backups/`, the last 5, made before each migration).
- Back up `/data` regularly **off the server**, and protect those backups like secrets: `secrets.json` can sign sessions and decrypt the Discord application secret.
- `AUTH_SECRET` can be provided by the environment (secret manager): it is then never written to disk. Changing it (or losing `secrets.json`) signs everyone out, and the saved Discord application secret can no longer be decrypted, so nobody can log in. The server then starts in **recovery mode**: it prints a **recovery code** in its logs (drawn at each start, never written to disk; same format and protections as the setup code: limited attempts, constant-time check), and `/setup` reopens **only** its "Discord application" step, to re-enter the Client ID and Client Secret, encrypted again with the current secret. Nothing else reopens (no owner claim, no site address). After the re-entry, the mode stays open (same code, same limits) until a Discord login succeeds, so a mistake can be corrected; it closes at the first session created. The change is recorded in the activity log. Do not share the logs while the recovery mode is open.
- If you set `AUTH_SECRET` yourself, use a random value, for example the output of `openssl rand -base64 32`. A value shorter than 32 characters is refused: the server does not start. A value long enough but trivial (fewer than 4 distinct characters, a repeated pattern, a sequence such as `abcd…` or `1234…`, blocks of a repeated character such as `aaaabbbb…`, an example value such as `change-me` or `dev-secret`) still starts, so that an update never breaks an installation, but a strong warning is printed at every start (the secret itself is never logged): replace it (this triggers the recovery mode above).
- Alternative: provide `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET` as environment variables. They take precedence over the saved values, and the recovery mode stays closed.
- The server runs as a non-root user (`node`, uid 1000) and only `/data` is writable. The image entrypoint starts as root only long enough to give `/data` to that user (without following symbolic links), then drops its privileges. Files created by the server are private (mode 600, folders 700).
- With a host folder mounted on `/data` (`-v ./data:/data`), its files belong to **uid 1000 of the host** after the first start, whichever host user that is (often the first user account). Restrict access to the folder itself on the host, and run your backups as root or as that uid.
- The provided compose files (`docker-compose.yml`, `docker-compose.caddy.yml`, and the one written by `install.sh`) harden the site container: `no-new-privileges`, read-only root filesystem (only `/data` and a 64 MB `/tmp` in memory are writable, so `DATA_DIR` and the `DATABASE_URL` file must stay under `/data`), every capability dropped except the five the entrypoint needs as root (`CHOWN`, `DAC_OVERRIDE`, `FOWNER`, `SETUID`, `SETGID`); the server process itself has none. The CI starts the image with exactly these options, and checks that each of the five is needed. Copy them if you write your own compose file.

### Accounts and roles

- Grant the ADMIN role sparingly: an ADMIN manages the settings and EDITOR roles. Only an OWNER can grant or remove ADMIN, and the last OWNER cannot be removed.
- Roles are recomputed at each login and at each server start, with the current configuration (`ADMIN_DISCORD_IDS`, Discord server roles). Without any automatic source, an account's role is the one given in **Admin › Users**. Whenever an account's role goes down (in the admin panel, at login or at startup), its sessions are closed immediately.
- Sessions have an absolute lifetime and are never extended: 7 days, or 24 hours when the role comes from the Discord server roles (read only at login). A role removed on Discord therefore stops working within 24 hours.
- To take a role away at once, the OWNER demotes the account in **Admin › Users**: the Discord server roles saved at its last login are forgotten and its sessions are closed. This takes effect immediately on the sessions, but it is not permanent: the roles are read again at the next login, so the role comes back if the member still has it on Discord. For a permanent removal, remove the role on Discord. An account listed in `ADMIN_DISCORD_IDS` cannot be demoted there: remove it from the variable and restart the server.

### Data kept

- At each Discord login, the site stores: the account's Discord ID, display name and avatar address, a technical non-routable address (`<Discord ID>@discord.invalid`), the date of the last login, its role, the Discord access and refresh tokens (encrypted), and, if a Discord server is configured, the IDs of its roles on that server. Each session also keeps the browser's user agent and the IP address (the IPv4 address, or the /64 prefix of an IPv6 address). Nothing else is collected (no email, no password).
- Expired sessions are deleted at startup, then once a day. Writes in the admin panel are recorded in the activity log with their author.
- To delete an account, the OWNER uses **Admin › Users › Delete** (neither their own account nor another OWNER). The account, its sessions and its Discord link are deleted; content it edited stays, without an author; the activity log keeps a trace of the deletion, without the account's name, and the name is removed from the entries about it. The automatic backups in `backups/` (the last 5) still hold it until they are rotated out, and so do your own off-server backups. The account is created again if the person logs in again, and gets its role back if it is still listed in `ADMIN_DISCORD_IDS` or still has a configured Discord server role: to remove the access, remove the ID from the variable or the role on Discord.

## Measures in place

- Pages and API: strict CSP (`script-src 'self'`, no inline script), pages never framed except the admin preview, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`.
- Writes: origin checked (`Origin` header required), role checked in every route, rate limits (login, setup, writes, uploads, search), JSON body limited to 1 MB.
- Content: strict schemas; rules and legal page documents sanitized on write (`http(s)`, `mailto` and relative links only, YouTube videos only) and checked again on display.
- Images: real type checked (signature), SVG refused, re-encoded to WebP (metadata stripped), size (`UPLOAD_MAX_MB`) and pixel count (25 megapixels) capped, one image processed at a time, random names.
- Outgoing requests (FiveM status, Discord members): fixed hosts, validated codes, redirects refused, bounded timeout and response size, 60 s cache. Visitors' browsers never contact FiveM or Discord.
- Supply chain: dependencies come from the npm registry, locked by `package-lock.json`. One exception, normal for Prisma: the migration engine (a native binary) is downloaded by the `@prisma/engines` install script from Prisma's servers while the image is **built**, outside the lockfile. Nothing is downloaded when the container starts (the CI starts it without any network). The Caddy image of the compose files is pinned by version and digest.
- Docker image: published only from a version tag on `main`, after the CI passed on that commit and a maintainer approved the release; each architecture built on its own native runner, with build tools and actions pinned by digest; signed build provenance attached to the image (check it with `gh attestation verify`, see the README).
