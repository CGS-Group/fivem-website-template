# Behind your own reverse proxy (nginx, Traefik…)

[Français](fr/reverse-proxy.md) · [Back to README](../../README.md)

If your server already runs a reverse proxy, start the site on a **local-only port** and let the proxy handle HTTPS.

## Rules

- Do not expose port 3000 publicly: bind it to `127.0.0.1` (or keep the container on the proxy's Docker network only).
- Set **`TRUST_PROXY=1`**: the site then reads the visitor IP (rate limits) and, during setup, the address from the `X-Forwarded-*` headers. Never enable it if port 3000 is reachable directly: anyone could forge those headers.
- The proxy must send `X-Forwarded-For` (append or replace), `X-Forwarded-Proto` and `X-Forwarded-Host`. The site reads the **last** value of each header.
- Set **`SITE_URL=https://your-domain`** so the address never depends on headers.
- Allow request bodies of about 10 MB for image uploads (`UPLOAD_MAX_MB`, 8 by default).

```sh
docker run -d --name fivem-website --restart unless-stopped \
  -p 127.0.0.1:3000:3000 -v fwt-data:/data \
  -e TRUST_PROXY=1 -e SITE_URL=https://play.my-server.com \
  ghcr.io/cgs-group/fivem-website-template:latest
```

## nginx

```nginx
server {
    listen 443 ssl http2;
    server_name play.my-server.com;
    # ssl_certificate / ssl_certificate_key: your certificates (e.g. certbot)

    client_max_body_size 10m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Host $host;
    }
}
```

## Traefik (Docker labels)

```yaml
services:
  site:
    image: ghcr.io/cgs-group/fivem-website-template:latest
    restart: unless-stopped
    environment:
      TRUST_PROXY: "1"
      SITE_URL: https://play.my-server.com
    volumes:
      - fwt-data:/data
    networks: [traefik]
    labels:
      - traefik.enable=true
      - traefik.http.routers.fwt.rule=Host(`play.my-server.com`)
      - traefik.http.routers.fwt.entrypoints=websecure
      - traefik.http.routers.fwt.tls.certresolver=letsencrypt
      - traefik.http.services.fwt.loadbalancer.server.port=3000

volumes:
  fwt-data:

networks:
  traefik:
    external: true
```

Traefik sets the `X-Forwarded-*` headers by default. Adapt the entry point, certificate resolver and network names to your setup.

## Behind a CDN (Cloudflare…)

With a CDN in front of your proxy, every request may seem to come from the CDN: rate limits then apply to all visitors together. Configure your proxy to restore the real visitor IP (for example nginx `real_ip_header CF-Connecting-IP` with Cloudflare's IP ranges).
