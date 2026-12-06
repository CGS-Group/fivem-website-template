# Deploy on Railway

[Français](fr/railway.md) · [Back to README](../../README.md)

[Railway](https://railway.com/) can run the published image or build the repository (a [`railway.json`](../../railway.json) is provided: Dockerfile build and health check).

1. **New project**: *Deploy from Docker Image* with `ghcr.io/cgs-group/fivem-website-template:latest`, or *Deploy from GitHub repo* with your fork (uses `railway.json`).
2. **Volume** (required): right-click the service › *Attach Volume*, mount path **`/data`**. Without it, your content is lost on each deploy.
3. **Variables**:
   ```env
   TRUST_PROXY=1
   SITE_URL=https://${{RAILWAY_PUBLIC_DOMAIN}}
   ```
   Railway sets `PORT` itself; the site listens on it. `TRUST_PROXY=1` is safe: the service is only reachable through Railway's proxy.
4. **Networking**: *Settings › Networking › Generate Domain* (or add your own domain, then put it in `SITE_URL`).
5. Open the *Deploy Logs*: copy the `Code d'installation` line and go to `https://<your-domain>/setup`.

**Update**: redeploy the service (image) or push to your fork (repository).
