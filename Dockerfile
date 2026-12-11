# syntax=docker/dockerfile:1
#
# Image unique du site : rendu serveur, API, administration et base SQLite,
# dans un seul processus Node, sur un seul port.
#
#   docker run -p 127.0.0.1:3000:3000 -v fwt-data:/data ghcr.io/cgs-group/fivem-website-template:latest
#
# Aucune variable n'est obligatoire : ouvrir http://localhost:3000/setup et
# suivre l'assistant (le code d'installation s'affiche dans les journaux).
#
# Base : Debian « bookworm-slim » (glibc) plutôt qu'Alpine (musl) : sharp,
# better-sqlite3 et Prisma publient des binaires précompilés glibc pour amd64
# et arm64, testés en priorité ; aucune compilation ni bibliothèque de
# compatibilité à prévoir.
#
# Multi-architecture (amd64 + arm64) : le build du site (JS, CSS, variantes
# AVIF/WebP des images) ne dépend pas de l'architecture et tourne une seule
# fois sur la machine de build ($BUILDPLATFORM, sans émulation) ; seules les
# dépendances de production, qui contiennent des binaires natifs, sont
# installées pour l'architecture cible.

# Image de base épinglée par empreinte (mise à jour par Dependabot), même
# image dans les trois étapes.

# ─── Étape 1 : build du site (architecture de la machine de build) ───────────
FROM --platform=$BUILDPLATFORM node:24-bookworm-slim@sha256:f3690d9da7fcdea20facb2f14f08cbd0f6e442164d8b4bae44f11e850597b48f AS build
WORKDIR /app

# OpenSSL : détecté par Prisma au « prisma generate » (postinstall).
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*

# Le postinstall lance « prisma generate » : schéma et configuration d'abord.
# .npmrc : seuls les scripts d'installation relus dans « allowScripts »
# s'exécutent, tout autre fait échouer l'installation (strict-allow-scripts).
COPY package.json package-lock.json .npmrc prisma.config.ts ./
COPY prisma ./prisma
RUN npm ci --no-audit --no-fund

COPY . .
RUN npm run build

# ─── Étape 2 : dépendances de production (architecture cible) ────────────────
FROM node:24-bookworm-slim@sha256:f3690d9da7fcdea20facb2f14f08cbd0f6e442164d8b4bae44f11e850597b48f AS deps
WORKDIR /app

# Aucun outil de compilation : better-sqlite3 (13+) embarque ses binaires
# précompilés (prebuilds/linux-x64, linux-arm64). Il ne déclare pas de script
# d'installation, mais son binding.gyp ferait lancer « node-gyp rebuild » par
# npm : l'entrée « "better-sqlite3": false » d'« allowScripts » (package.json)
# l'empêche. Avec .npmrc (strict-allow-scripts), un paquet à script
# d'installation absent d'« allowScripts » fait échouer « npm ci » au lieu de
# s'exécuter.
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json .npmrc prisma.config.ts ./
COPY prisma ./prisma
# Puis on retire ce qui ne sert qu'au développement mais que npm installe
# quand même (dépendances facultatives d'autres paquets : outils de build et
# de test, moteurs Prisma des autres bases que SQLite, sources C et binaires
# better-sqlite3 des autres plateformes). Le client Prisma est déjà inclus
# dans dist/server : le dossier généré est inutile ici.
RUN npm ci --omit=dev --no-audit --no-fund \
    && rm -rf node_modules/vitest node_modules/@vitest node_modules/vite \
       node_modules/rolldown node_modules/@rolldown node_modules/lightningcss* \
       node_modules/esbuild node_modules/@esbuild node_modules/tsx \
       node_modules/typescript node_modules/@types server/generated \
    && if [ -d node_modules/@prisma/client/runtime ]; then \
         find node_modules/@prisma/client/runtime -name 'query_compiler_*' ! -name '*sqlite*' -delete; fi \
    && rm -rf node_modules/better-sqlite3/deps node_modules/better-sqlite3/src \
    && find node_modules/better-sqlite3/prebuilds -type f \
         ! -name "linux-$(node -p process.arch).node" -delete \
    && node -e "require('better-sqlite3')(':memory:').close()" \
    && npm cache clean --force

# ─── Étape 3 : exécution ─────────────────────────────────────────────────────
FROM node:24-bookworm-slim@sha256:f3690d9da7fcdea20facb2f14f08cbd0f6e442164d8b4bae44f11e850597b48f AS runtime
WORKDIR /app

# OpenSSL : requis par le moteur de migration de Prisma (prisma migrate
# deploy au démarrage). setpriv (util-linux, déjà présent) sert au point
# d'entrée pour quitter root.
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production \
    CHECKPOINT_DISABLE=1 \
    DATA_DIR=/data \
    PORT=3000 \
    HOST=0.0.0.0

# Code en lecture seule pour l'utilisateur d'exécution (fichiers à root).
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json prisma.config.ts ./
COPY prisma ./prisma
COPY docker/entrypoint.sh /usr/local/bin/fwt-entrypoint

# Données (base, sauvegardes, secrets générés, images envoyées) : seul dossier
# inscriptible, à monter en volume.
RUN chmod 755 /usr/local/bin/fwt-entrypoint \
    && mkdir -p /data && chown node:node /data && chmod 700 /data
VOLUME ["/data"]

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --start-interval=2s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]

LABEL org.opencontainers.image.title="FiveM Website Template" \
      org.opencontainers.image.description="FiveM server website with a built-in admin panel and Discord login" \
      org.opencontainers.image.source="https://github.com/CGS-Group/fivem-website-template" \
      org.opencontainers.image.licenses="LicenseRef-MIT-Commons-Clause"

# Le point d'entrée démarre en root le temps de préparer /data, puis lance le
# serveur sous l'utilisateur « node » (cf. docker/entrypoint.sh).
ENTRYPOINT ["fwt-entrypoint"]
# Chemin absolu : certains hébergeurs (Pterodactyl) changent le dossier de travail.
CMD ["node", "/app/dist/server/index.js"]
