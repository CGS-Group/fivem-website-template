# Deploy on a VPS (Debian / Ubuntu) with `install.sh`

[Français](fr/vps.md) · [Back to README](../../README.md)

One command installs Docker, the site and [Caddy](https://caddyserver.com/) (automatic HTTPS with Let's Encrypt).

## Before you start

- A Debian 11+ or Ubuntu 22.04+ server with root access (1 GB of RAM is enough).
- A domain or subdomain (for example `play.my-server.com`) whose DNS `A` record (and `AAAA` if you use IPv6) points to the server's IP.
- Ports **80** and **443** open (in your host's firewall panel too).

## Install

```sh
curl -fsSL https://raw.githubusercontent.com/CGS-Group/fivem-website-template/main/install.sh -o install.sh
less install.sh                      # optional: read it first
sudo bash install.sh play.my-server.com
```

Without an argument, the script asks for the domain. It:

1. installs Docker with the official script (`get.docker.com`) if it is missing;
2. writes `/opt/fivem-website-template/docker-compose.yml` (site + Caddy) and `.env` (`DOMAIN=…`); if an existing `docker-compose.yml` differs (changed by hand or written by an older version), it is kept as `docker-compose.yml.bak-<date>`: the variables of its `environment:` block are not carried over, copy them into `.env`;
3. opens ports 80/443 if `ufw` is active;
4. pulls the images, starts them and prints the address and the **setup code**.

Open `https://play.my-server.com/setup` and follow the wizard ([First launch](../../README.md#first-launch-and-setup-code)).

## Everyday commands

Run them from `/opt/fivem-website-template`:

| Action | Command |
| --- | --- |
| Logs (setup code, errors) | `docker compose logs site` |
| Update | `docker compose pull && docker compose up -d` |
| Restart | `docker compose restart site` |
| Stop / start | `docker compose stop` / `docker compose up -d` |
| Change the domain | `sudo bash install.sh new-domain.com` |

To add optional variables (see [`.env.example`](../../.env.example)), add them to `/opt/fivem-website-template/.env` (one `NAME=value` per line), then run `docker compose up -d`. The site receives every variable of this file, and running `install.sh` again keeps them. Do not edit `docker-compose.yml`: `install.sh` rewrites it.

## Troubleshooting

- **No HTTPS certificate**: check that the domain resolves to the server (`getent hosts play.my-server.com`) and that ports 80/443 are reachable from the internet, then `docker compose logs caddy`.
- **Discord login fails**: the redirect URL in the Discord portal must be exactly `https://play.my-server.com/api/auth/callback/discord`.
- **Data**: everything lives in the Docker volume `fivem-website-template_fwt-data` (see [Backup and restore](../../README.md#backup-and-restore)).
