# Deploy on Dokploy

[Français](fr/dokploy.md) · [Back to README](../../README.md)

[Dokploy](https://dokploy.com/) runs the image behind its Traefik proxy, with automatic HTTPS.

1. **Create a service**: in your project, *Create Service › Application*.
2. **Source**: choose **Docker**, image `ghcr.io/cgs-group/fivem-website-template:latest`, then *Save*.
3. **Volume**: *Advanced › Volumes / Mounts › Add Volume*: type **Volume Mount**, name `fwt-data`, mount path **`/data`**. Without it, your content is lost on each redeploy.
4. **Environment** (*Environment* tab):
   ```env
   TRUST_PROXY=1
   SITE_URL=https://play.my-server.com
   ```
   `TRUST_PROXY=1` is safe here: the container is only reachable through Traefik.
5. **Domain** (*Domains* tab): add `play.my-server.com`, container port **3000**, HTTPS on with Let's Encrypt.
6. **Deploy**, then open the *Logs* tab: copy the `Code d'installation` line and go to `https://play.my-server.com/setup`.

**Update**: click *Deploy* again (the `latest` image is pulled), or pin a version tag such as `:1.0.0`.

Alternative: create a **Compose** service and paste [`docker-compose.yml`](../../docker-compose.yml) (remove the `ports:` block and set the domain in the *Domains* tab, service `site`, port 3000).
