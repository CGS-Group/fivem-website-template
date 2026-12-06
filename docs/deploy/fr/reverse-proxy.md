# Derrière votre propre proxy (nginx, Traefik…)

[English](../reverse-proxy.md) · [Retour au README](../../../README.fr.md)

Si votre serveur a déjà un proxy, lancez le site sur un **port local uniquement** et laissez le proxy gérer le HTTPS.

## Règles

- N'exposez pas le port 3000 publiquement : liez-le à `127.0.0.1` (ou gardez le conteneur sur le seul réseau Docker du proxy).
- Définissez **`TRUST_PROXY=1`** : le site lit alors l'IP du visiteur (limites de débit) et, pendant l'installation, l'adresse dans les en-têtes `X-Forwarded-*`. Ne l'activez jamais si le port 3000 est joignable directement : n'importe qui pourrait falsifier ces en-têtes.
- Le proxy doit envoyer `X-Forwarded-For` (ajout ou remplacement), `X-Forwarded-Proto` et `X-Forwarded-Host`. Le site lit la **dernière** valeur de chaque en-tête.
- Définissez **`SITE_URL=https://votre-domaine`** pour que l'adresse ne dépende jamais des en-têtes.
- Acceptez des corps de requête d'environ 10 Mo pour l'envoi d'images (`UPLOAD_MAX_MB`, 8 par défaut).

```sh
docker run -d --name fivem-website --restart unless-stopped \
  -p 127.0.0.1:3000:3000 -v fwt-data:/data \
  -e TRUST_PROXY=1 -e SITE_URL=https://jouer.mon-serveur.fr \
  ghcr.io/cgs-group/fivem-website-template:latest
```

Les exemples de configuration **nginx** et **Traefik** sont dans la [version anglaise](../reverse-proxy.md#nginx) (fichiers de configuration identiques).

## Derrière un CDN (Cloudflare…)

Avec un CDN devant votre proxy, toutes les requêtes peuvent sembler venir du CDN : les limites de débit s'appliquent alors à tous les visiteurs ensemble. Configurez votre proxy pour retrouver la vraie IP du visiteur (par exemple nginx `real_ip_header CF-Connecting-IP` avec les plages d'IP de Cloudflare).
