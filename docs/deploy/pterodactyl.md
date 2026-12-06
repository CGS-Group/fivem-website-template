# Deploy on Pterodactyl

[Français](fr/pterodactyl.md) · [Back to README](../../README.md)

An egg is provided: [`pterodactyl-egg.json`](pterodactyl-egg.json). It runs the official Docker image (nothing is compiled on your node) and stores the data in the server's storage (`/home/container/data`).

## Import the egg (panel administrator)

1. *Admin › Nests*: pick a nest (or create one, e.g. "Websites"), then **Import Egg** and upload `pterodactyl-egg.json`.
2. If your Wings configuration restricts images, allow `ghcr.io/cgs-group/fivem-website-template:latest`.

## Create the server

1. *Admin › Servers › Create New*, choose the egg **FiveM Website Template**.
2. **Allocation**: the port visitors will use (the site listens on the allocated port automatically).
3. **Resources**: 512 MB of RAM and 1 GB of disk are enough to start.
4. Start the server. The console prints `Code d'installation : XXXX-XXXX`: open `http://<node-ip>:<port>/setup` and follow the wizard.

## HTTPS and address

Pterodactyl exposes the allocated port directly, in plain HTTP. For a public site:

- put a reverse proxy with a certificate in front (see [reverse-proxy.md](reverse-proxy.md)), set the **Behind a reverse proxy** variable to `1` only if the allocated port is no longer reachable directly, and set **Site address** to `https://your-domain`;
- run the `/setup` wizard from the final HTTPS address, so it saves the right address (also editable later in *Admin › Site settings*).

## Notes

- **Update**: restart the server; Wings pulls the image again if your node is configured to (otherwise `docker pull ghcr.io/cgs-group/fivem-website-template:latest` on the node).
- **Backups**: Pterodactyl backups include `/home/container/data` (database, uploads, secrets).
- The process runs as the Pterodactyl container user; nothing outside `/home/container` is written.
