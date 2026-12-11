#!/usr/bin/env bash
# FiveM Website Template: one-command install on a Debian or Ubuntu VPS.
#
#   curl -fsSL https://raw.githubusercontent.com/CGS-Group/fivem-website-template/main/install.sh -o install.sh
#   sudo bash install.sh your-domain.com
#
# What it does (safe to run again, e.g. to change the domain or update):
#   1. installs Docker with the official script (get.docker.com) if missing;
#   2. asks for your domain (or takes it as the first argument);
#   3. writes /opt/fivem-website-template/docker-compose.yml (site + Caddy,
#      automatic HTTPS) and its .env file (variables you add to .env are kept
#      and passed to the site; an existing docker-compose.yml that differs
#      is kept as a copy before being rewritten);
#   4. pulls the images, starts everything and prints the setup code.
#
# Before running it, point your domain's DNS record (A, and AAAA if you have
# IPv6) to this server and make sure ports 80 and 443 are reachable.
#
# Options (environment variables):
#   INSTALL_DIR  install folder            (default: /opt/fivem-website-template)
#   IMAGE        site image                (default: ghcr.io/cgs-group/fivem-website-template:latest)
set -euo pipefail

INSTALL_DIR="${INSTALL_DIR:-/opt/fivem-website-template}"
IMAGE="${IMAGE:-ghcr.io/cgs-group/fivem-website-template:latest}"

bold() { printf '\033[1m%s\033[0m\n' "$*"; }
info() { printf '  %s\n' "$*"; }
warn() { printf '\033[33m! %s\033[0m\n' "$*" >&2; }
die() {
  printf '\033[31mx %s\033[0m\n' "$*" >&2
  exit 1
}

# ─── Checks ──────────────────────────────────────────────────────────────────
if [ "$(id -u)" -ne 0 ]; then
  if command -v sudo >/dev/null 2>&1; then
    exec sudo INSTALL_DIR="$INSTALL_DIR" IMAGE="$IMAGE" bash "$0" "$@"
  fi
  die "Run this script as root (sudo bash install.sh)."
fi

if [ -r /etc/os-release ]; then
  # shellcheck disable=SC1091
  . /etc/os-release
fi
case " ${ID:-} ${ID_LIKE:-} " in
  *" debian "* | *" ubuntu "*) ;;
  *) die "This script supports Debian and Ubuntu only. See docs/deploy/ for other setups." ;;
esac

# ─── Domain ──────────────────────────────────────────────────────────────────
DOMAIN="${1:-${DOMAIN:-}}"
if [ -z "$DOMAIN" ] && [ -f "$INSTALL_DIR/.env" ]; then
  DOMAIN="$(sed -n 's/^DOMAIN=//p' "$INSTALL_DIR/.env" | tail -n 1)"
  [ -n "$DOMAIN" ] && info "Using the domain from the previous install: $DOMAIN"
fi
if [ -z "$DOMAIN" ]; then
  if [ -r /dev/tty ]; then
    printf 'Domain name of your site (e.g. play.my-server.com): ' >/dev/tty
    read -r DOMAIN </dev/tty
  else
    die "No domain given. Usage: sudo bash install.sh your-domain.com"
  fi
fi
# Accept "https://example.com/" and keep only the host name.
DOMAIN="${DOMAIN#http://}"
DOMAIN="${DOMAIN#https://}"
DOMAIN="${DOMAIN%%/*}"
DOMAIN="$(printf '%s' "$DOMAIN" | tr '[:upper:]' '[:lower:]')"
# Whole value checked (a line break or any other character is refused): the
# domain is written to .env and used in the Caddy command.
domain_re='^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$'
if [[ ! "$DOMAIN" =~ $domain_re ]]; then
  die "\"$DOMAIN\" is not a valid domain name (expected something like play.my-server.com)."
fi

bold "FiveM Website Template: installing for https://$DOMAIN"

# ─── Docker ──────────────────────────────────────────────────────────────────
export DEBIAN_FRONTEND=noninteractive
if ! command -v docker >/dev/null 2>&1; then
  bold "Installing Docker (official script from get.docker.com)…"
  apt-get update -qq
  apt-get install -y -qq ca-certificates curl >/dev/null
  tmp="$(mktemp)"
  curl -fsSL https://get.docker.com -o "$tmp"
  sh "$tmp"
  rm -f "$tmp"
fi
if ! docker compose version >/dev/null 2>&1; then
  bold "Installing the Docker Compose plugin…"
  apt-get update -qq
  apt-get install -y -qq docker-compose-plugin >/dev/null
fi
if command -v systemctl >/dev/null 2>&1; then
  systemctl enable --now docker >/dev/null 2>&1 || true
fi

# ─── Network hints (warnings only) ───────────────────────────────────────────
if ! getent ahosts "$DOMAIN" >/dev/null 2>&1; then
  warn "$DOMAIN does not resolve yet: HTTPS will work once its DNS record points to this server."
fi
if command -v ufw >/dev/null 2>&1 && grep -q '^Status: active' <<<"$(ufw status 2>/dev/null || true)"; then
  info "Firewall (ufw) active: opening ports 80 and 443."
  ufw allow 80/tcp >/dev/null
  ufw allow 443/tcp >/dev/null
  ufw allow 443/udp >/dev/null
fi

# ─── Files ───────────────────────────────────────────────────────────────────
mkdir -p "$INSTALL_DIR"
cd "$INSTALL_DIR"

# .env: keep any variable already added by hand, (re)write DOMAIN and IMAGE.
touch .env
chmod 600 .env
sed -i -e '/^DOMAIN=/d' -e '/^IMAGE=/d' .env
printf 'DOMAIN=%s\nIMAGE=%s\n' "$DOMAIN" "$IMAGE" >>.env

# Same services as docker-compose.caddy.yml in the repository (same hardening,
# same Caddy image: Dependabot does not see this copy, so bump the Caddy image
# here together with docker-compose.caddy.yml; server/deploiement.test.ts
# fails if they differ), plus env_file:
# the variables of .env reach the site. Written to a temporary file first; an
# existing docker-compose.yml that differs (changed by hand, or written by an
# older version of this script) is kept as a timestamped copy (600) before
# being replaced.
compose_tmp="$(mktemp docker-compose.yml.XXXXXX)"
cat >"$compose_tmp" <<'YAML'
# FiveM Website Template with Caddy (automatic HTTPS). Written by install.sh:
# running it again rewrites this file (a differing copy is kept first).
# Add your own variables to the .env file next to this one, not here: the
# site receives them (env_file), then run docker compose up -d.
#
#   docker compose logs site          # setup code, errors
#   docker compose pull && docker compose up -d   # update
services:
  site:
    image: ${IMAGE:-ghcr.io/cgs-group/fivem-website-template:latest}
    restart: unless-stopped
    # Hardening (proved by the CI docker job with the same options): no
    # privilege gain, read-only root filesystem (only /data and /tmp are
    # writable), and every capability dropped except the five the entrypoint
    # needs, as root, to give /data to the node user and then drop root
    # (docker/entrypoint.sh). The server itself runs as node, with none.
    security_opt:
      - no-new-privileges:true
    read_only: true
    tmpfs:
      - /tmp:size=64m
    cap_drop:
      - ALL
    cap_add:
      - CHOWN
      - DAC_OVERRIDE
      - FOWNER
      - SETUID
      - SETGID
    # Optional variables (see .env.example in the repository), e.g.
    # ADMIN_DISCORD_IDS=your-discord-user-id or FIVEM_SERVER_CODE=abc123.
    env_file: .env
    environment:
      TRUST_PROXY: "1"
      SITE_URL: https://${DOMAIN:?set DOMAIN in .env}
    volumes:
      - fwt-data:/data

  caddy:
    image: caddy:2.11.9@sha256:ba5419d52b77fc3e52d78418342ed27f009d9d36dbae790d12a5dfbbde1b4ab7
    restart: unless-stopped
    depends_on:
      - site
    ports:
      - "80:80"
      - "443:443"
      - "443:443/udp"
    command: caddy reverse-proxy --from ${DOMAIN} --to site:3000
    volumes:
      - caddy-data:/data
      - caddy-config:/config

volumes:
  fwt-data:
  caddy-data:
  caddy-config:
YAML
chmod 644 "$compose_tmp"
if [ -f docker-compose.yml ] && ! cmp -s "$compose_tmp" docker-compose.yml; then
  backup="docker-compose.yml.bak-$(date +%Y%m%d-%H%M%S)"
  cp -p docker-compose.yml "$backup"
  # It may hold secrets added to its environment: block.
  chmod 600 "$backup"
  warn "The existing docker-compose.yml differs from the new one: copy kept in $INSTALL_DIR/$backup."
  warn "Variables of its environment: block are NOT carried over: copy the ones you added into $INSTALL_DIR/.env (NAME=value), then run: docker compose up -d"
fi
mv -f "$compose_tmp" docker-compose.yml

# ─── Start ───────────────────────────────────────────────────────────────────
bold "Downloading images and starting…"
docker compose pull --quiet
docker compose up -d --remove-orphans

info "Waiting for the site to be ready…"
status=""
for _ in $(seq 1 60); do
  cid="$(docker compose ps -q site)"
  status="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{end}}' "$cid" 2>/dev/null || true)"
  [ "$status" = "healthy" ] && break
  sleep 2
done
if [ "$status" != "healthy" ]; then
  warn "The site is not healthy yet. Check the logs: cd $INSTALL_DIR && docker compose logs site"
fi

code="$(docker compose logs --no-color site 2>/dev/null | sed -n "s/.*Code d'installation : //p" | tail -n 1 | tr -d '\r' || true)"

echo
bold "Done. Your site: https://$DOMAIN"
if [ -n "$code" ]; then
  info "Finish the setup at https://$DOMAIN/setup"
  info "Setup code: $code"
else
  info "Setup already finished? Admin panel: https://$DOMAIN/admin"
fi
info "Setup code and logs at any time: cd $INSTALL_DIR && docker compose logs site"
info "Update later: cd $INSTALL_DIR && docker compose pull && docker compose up -d"
info "Data (database, uploads, backups) lives in the Docker volume \"$(basename "$INSTALL_DIR")_fwt-data\"."
