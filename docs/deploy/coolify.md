# Deploy on Coolify

[Français](fr/coolify.md) · [Back to README](../../README.md)

[Coolify](https://coolify.io/) runs the image behind its proxy, with automatic HTTPS.

1. **New resource**: in your project, *+ New › Docker Image*.
2. **Image**: `ghcr.io/cgs-group/fivem-website-template:latest`.
3. **Network**: *Ports Exposes* = **3000**. *Domains* = `https://play.my-server.com` (Coolify issues the certificate).
4. **Storage** (*Persistent Storage › + Add › Volume Mount*): name `fwt-data`, destination path **`/data`**. Without it, your content is lost on each redeploy.
5. **Environment variables**:
   ```env
   TRUST_PROXY=1
   SITE_URL=https://play.my-server.com
   ```
   `TRUST_PROXY=1` is safe as long as you do not also publish port 3000 on the host (*Ports Mappings* left empty).
6. **Deploy**, then open the *Logs*: copy the `Code d'installation` line and go to `https://play.my-server.com/setup`.

The image has a built-in health check on `/api/health`; Coolify uses it automatically.

**Update**: *Redeploy* (pulls `latest`), or pin a version tag such as `:1.0.0`.

Alternative: *+ New › Docker Compose Empty* and paste [`docker-compose.yml`](../../docker-compose.yml), removing the `ports:` block.
