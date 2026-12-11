<div align="center">

# FiveM Website Template

**Un site prêt à l'emploi pour votre serveur FiveM, avec son administration et la connexion Discord.**
Un seul conteneur Docker, un seul port, aucune configuration obligatoire.

[English](README.md) · Français

![Page d'accueil du site de démonstration](docs/images/home.webp)

</div>

## Sommaire

- [Ce que c'est](#ce-que-cest)
- [Pourquoi BrawlingBlock ?](#pourquoi-brawlingblock-)
- [Fonctionnalités](#fonctionnalités)
- [Démarrage en une commande](#démarrage-en-une-commande)
- [Installation sur un VPS avec HTTPS](#installation-sur-un-vps-avec-https)
- [Autres hébergements](#autres-hébergements)
- [Créer l'application Discord](#créer-lapplication-discord)
- [Premier lancement et code d'installation](#premier-lancement-et-code-dinstallation)
- [Personnaliser le site](#personnaliser-le-site)
- [Remplacer les images Rockstar](#remplacer-les-images-rockstar)
- [Mettre à jour](#mettre-à-jour)
- [Sauvegarder et restaurer](#sauvegarder-et-restaurer)
- [Variables d'environnement](#variables-denvironnement)
- [Développement local](#développement-local)
- [Sécurité](#sécurité)
- [Licence et crédits](#licence-et-crédits)

## Ce que c'est

Un site complet pour un serveur FiveM roleplay :

- un **site public** rapide (accueil, règlement, pages légales), rendu côté serveur pour un bon référencement ;
- une **administration** sur `/admin` pour modifier chaque texte, image et page depuis le navigateur, sans toucher au code ;
- une **connexion Discord** pour votre équipe, configurée en quelques clics par l'assistant `/setup`.

Tout tient dans **une seule application Node.js** avec une base SQLite intégrée : pas de base externe, pas de Redis, pas de front et de back à héberger séparément.

## Pourquoi BrawlingBlock ?

Ce site a été conçu pour **BrawlingBlock**, le serveur FiveM roleplay carcéral que nous faisions tourner chez CGS. Plutôt qu'un squelette vide, nous le publions **tel qu'il était en production** : même design, mêmes sections, vrais textes, vraie FAQ. Vous avez un exemple concret qui fonctionne dès le premier lancement.

Faites-en le vôtre depuis l'administration : nom du serveur, logo, textes, images, lien Discord, code du serveur FiveM, réseaux sociaux, règlement et pages légales. Rien dans le code n'est lié à BrawlingBlock.

## Fonctionnalités

<img src="docs/images/admin-editor.webp" alt="Administration : édition du bandeau d'accueil avec aperçu en direct" width="100%">

- **Édition visuelle de chaque section de l'accueil** (barre de navigation, bandeau, points forts, histoire, galerie, FAQ, pied de page…) : brouillon, aperçu bureau/mobile en direct, publication en un clic, historique des versions et restauration.
- **Règlement** : catégories et pages avec un éditeur de texte riche, révisions et restauration.
- **Pages légales** (CGU, mentions légales, confidentialité) avec variables (`{{contact}}`, `{{domaine}}`).
- **Médiathèque** : images converties en WebP, métadonnées retirées.
- **Connexion Discord et rôles** : propriétaire, administrateurs, éditeurs ; rôles d'un serveur Discord en option.
- **Journal d'activité** de chaque modification.
- **Statut FiveM en direct** (joueurs connectés) et **nombre de membres Discord**, lus par le serveur et mis en cache.
- **Référencement** : rendu serveur, sitemap, robots.txt, Open Graph, données structurées (JSON-LD, FAQ).
- **Performances** : images AVIF/WebP adaptées à l'écran, fichiers précompressés, cache des pages de 60 s vidé à chaque publication.
- **Sécurité** : CSP stricte, protection CSRF, limites de débit, texte riche assaini, image Docker sans root (voir [SECURITY.md](SECURITY.md)).
- **Sauvegardes automatiques** de la base avant chaque migration.

![Section galerie du site de démonstration](docs/images/home-gallery.webp)

## Démarrage en une commande

Avec [Docker](https://docs.docker.com/get-docker/) installé :

```sh
docker run -d --name fivem-website -p 127.0.0.1:3000:3000 -v fwt-data:/data ghcr.io/cgs-group/fivem-website-template:latest
```

Ouvrez <http://localhost:3000> : le site de démonstration est déjà là. Allez ensuite sur <http://localhost:3000/setup> et suivez l'assistant (voir [Premier lancement](#premier-lancement-et-code-dinstallation)).

Le port n'est publié que sur cette machine (`127.0.0.1`), pour essayer le site en local. Pour un serveur public, utilisez l'[installation sur un VPS avec HTTPS](#installation-sur-un-vps-avec-https) ou [`docker-compose.caddy.yml`](docker-compose.caddy.yml) : le site n'est alors servi qu'en HTTPS.

Vous préférez Docker Compose ? Téléchargez [`docker-compose.yml`](docker-compose.yml) puis lancez `docker compose up -d`.

## Installation sur un VPS avec HTTPS

Sur un serveur **Debian ou Ubuntu** neuf, avec un nom de domaine qui pointe dessus (enregistrement DNS `A`) et les ports 80/443 ouverts :

```sh
curl -fsSL https://raw.githubusercontent.com/CGS-Group/fivem-website-template/main/install.sh -o install.sh
sudo bash install.sh jouer.mon-serveur.fr
```

Le script installe Docker si besoin (script officiel de get.docker.com), écrit un fichier Compose avec [Caddy](https://caddyserver.com/) pour le HTTPS automatique dans `/opt/fivem-website-template`, démarre le tout et affiche votre **code d'installation**. Le relancer ne casse rien (changement de domaine, mise à jour). Détails : [docs/deploy/fr/vps.md](docs/deploy/fr/vps.md).

Docker déjà installé ? Utilisez [`docker-compose.caddy.yml`](docker-compose.caddy.yml) :

```sh
DOMAIN=jouer.mon-serveur.fr docker compose -f docker-compose.caddy.yml up -d
```

## Autres hébergements

| Plateforme | Guide |
| --- | --- |
| Dokploy | [docs/deploy/fr/dokploy.md](docs/deploy/fr/dokploy.md) |
| Coolify | [docs/deploy/fr/coolify.md](docs/deploy/fr/coolify.md) |
| Pterodactyl (egg fourni) | [docs/deploy/fr/pterodactyl.md](docs/deploy/fr/pterodactyl.md) |
| Railway | [docs/deploy/fr/railway.md](docs/deploy/fr/railway.md) |
| VPS avec `install.sh` | [docs/deploy/fr/vps.md](docs/deploy/fr/vps.md) |
| Derrière votre nginx / Traefik | [docs/deploy/fr/reverse-proxy.md](docs/deploy/fr/reverse-proxy.md) |

L'image est publiée pour **amd64 et arm64** (fonctionne sur Raspberry Pi 4/5 et serveurs ARM).

## Créer l'application Discord

L'administration utilise « Se connecter avec Discord ». Il faut une application Discord (gratuite) ; aucun bot n'est nécessaire.

1. Allez sur le [portail développeur de Discord](https://discord.com/developers/applications) et cliquez sur **New Application**. Donnez-lui un nom (par exemple celui de votre serveur) et acceptez les conditions.
2. Ouvrez l'onglet **OAuth2**. Dans **Redirects**, cliquez sur **Add Redirect** et collez l'**URL de redirection affichée par l'assistant `/setup`**, exactement comme elle apparaît, par exemple :
   `https://jouer.mon-serveur.fr/api/auth/callback/discord`
   Puis cliquez sur **Save Changes**.
3. Sur le même onglet, copiez le **Client ID**, puis cliquez sur **Reset Secret** et copiez le **Client Secret**.
4. Collez les deux à l'étape 2 de l'assistant `/setup`. Le secret est enregistré chiffré dans la base.

L'URL de redirection doit correspondre à l'adresse du site **au caractère près** (`https`, domaine, sans barre finale). Si vous changez de domaine plus tard, ajoutez la nouvelle URL dans le portail Discord et mettez à jour l'adresse dans **Administration › Réglages du site** (propriétaire seulement).

## Premier lancement et code d'installation

1. Démarrez le site puis ouvrez `/setup` (par exemple `https://jouer.mon-serveur.fr/setup`).
2. Saisissez le **code d'installation**. Il s'affiche dans les journaux du serveur à chaque démarrage, tant que l'installation n'est pas terminée :
   ```sh
   docker logs fivem-website          # docker run
   docker compose logs site           # docker compose / install.sh
   ```
   Cherchez la ligne `Code d'installation : XXXX-XXXX`. Le code prouve que vous avez la main sur le serveur : personne d'autre ne peut prendre le contrôle d'un site fraîchement déployé.
3. Créez l'application Discord (voir plus haut) et collez son Client ID et son Secret.
4. Cliquez sur **Se connecter avec Discord** : votre compte devient **propriétaire** du site.

Ensuite, `/setup` est fermé définitivement et l'administration est sur `/admin`.

**Adresse du site.** L'adresse utilisée pendant l'installation (par exemple `https://jouer.mon-serveur.fr`) est enregistrée et sert ensuite aux liens absolus, au sitemap et à l'URL de redirection Discord. Lancez donc l'assistant depuis l'adresse définitive (votre domaine en HTTPS, pas l'IP du serveur). Le propriétaire peut la modifier ensuite dans **Administration › Réglages du site** (puis continuer depuis la nouvelle adresse), sauf si `SITE_URL` est définie (la variable prime toujours, et permet de reprendre la main après une adresse erronée).

## Personnaliser le site

### Depuis l'administration (sans code)

Commencez par **Administration › Réglages du site** : nom du serveur, logo, favicon, invitation Discord, réseaux sociaux, e-mail de contact, code du serveur FiveM (`cfx.re/join/xxxxxx`), textes de référencement et image de partage. Modifiez ensuite chaque section de l'accueil, le règlement et les pages légales. Chaque modification reste un brouillon jusqu'à **Publier** ; les versions précédentes peuvent être restaurées.

Un compte qui se connecte avec Discord n'a accès à rien tant que vous ne lui donnez pas un rôle dans **Administration › Utilisateurs** (éditeur ou administrateur), ou qu'il n'est pas listé dans `ADMIN_DISCORD_IDS`, ou qu'un rôle de votre serveur Discord n'est pas associé (`DISCORD_GUILD_ID` + `DISCORD_ADMIN_ROLE_ID` / `DISCORD_EDITOR_ROLE_ID`).

### Dans le code

| Quoi | Où |
| --- | --- |
| Sections de l'accueil (composants React) | `src/components/` (`Hero.tsx`, `Features.tsx`, `Gallery.tsx`, `FAQ.tsx`…) |
| Pages (règlement, pages légales, 404) | `src/pages/` |
| Champs éditables de chaque section (ce que montre l'admin) | `src/content/schemas.ts` |
| Contenu par défaut, affiché tant qu'une section n'est pas publiée | `src/content/defaults.ts` |
| Valeurs de démonstration (domaine, hébergeur, code FiveM) | `src/content/demo.ts` |
| Couleurs et polices | `src/theme.css`, `src/fonts/` |
| Images intégrées | `src/assets/` (variantes AVIF/WebP générées au build) |
| Favicons, image de partage | `public/` |
| Administration | `src/admin/`, composants d'interface partagés dans `src/ui/` |
| Serveur (Hono : rendu, API, connexion) | `server/` |
| Schéma et migrations de la base (Prisma, SQLite) | `prisma/` |

Après une modification du code, construisez votre propre image (`docker build -t mon-site .`) ou lancez le site avec Node (voir [Développement local](#développement-local)).

## Remplacer les images Rockstar

Les images de jeu de `src/assets/` proviennent du **kit de presse de Rockstar Games** (Grand Theft Auto VI). Elles appartiennent à Rockstar Games / Take-Two Interactive et **ne sont pas couvertes par la licence du dépôt** : elles sont là uniquement pour montrer le rendu du site. **Remplacez-les par vos propres visuels** avant de mettre en ligne le site de votre serveur :

- le plus simple : envoyez vos images dans **Administration › Médias** et choisissez-les dans chaque section ;
- ou remplacez les fichiers de `src/assets/` (mêmes noms) et reconstruisez.

Le logo de BrawlingBlock (`src/assets/logosf.png`) et l'image de partage (`public/og-image.jpg`) sont aussi à remplacer. Voir [NOTICE.md](NOTICE.md).

## Mettre à jour

```sh
docker compose pull && docker compose up -d        # Compose ou install.sh (depuis /opt/fivem-website-template)
```

Avec `docker run` : `docker pull ghcr.io/cgs-group/fivem-website-template:latest`, puis supprimez et recréez le conteneur avec le même volume. Votre contenu est conservé : il vit dans le volume `/data`. Au démarrage, la base est **sauvegardée automatiquement** (`/data/backups`, les 5 dernières) avant l'application des migrations.

Pour figer une version plutôt que `latest`, utilisez une étiquette comme `ghcr.io/cgs-group/fivem-website-template:1.0.0` (voir les [versions](https://github.com/CGS-Group/fivem-website-template/releases) et le [CHANGELOG](CHANGELOG.md)). Les préversions (`1.2.0-rc.1`) ne deviennent jamais `latest`.

Pour vérifier qu'une image a bien été construite par le workflow de publication de ce dépôt (provenance signée, pour les versions publiées après la 1.0.2), avec la [CLI GitHub](https://cli.github.com/) :

```sh
gh attestation verify oci://ghcr.io/cgs-group/fivem-website-template:latest \
  --repo CGS-Group/fivem-website-template \
  --signer-workflow CGS-Group/fivem-website-template/.github/workflows/release.yml
```

La version 1.1.0 peut ne pas avoir d'attestation : sa signature a échoué pendant une panne du journal de transparence Sigstore. Prenez une version ultérieure si vous en exigez une.

## Sauvegarder et restaurer

Le volume `/data` contient **tout** : la base (`app.db`), les images envoyées (`uploads/`), les secrets générés (`secrets.json`) et les sauvegardes automatiques (`backups/`). Sauvegardez-le régulièrement, **hors du serveur**, et gardez ces sauvegardes privées (`secrets.json` permet de signer des sessions).

Trouvez le nom du volume avec `docker volume ls` (par exemple `fwt-data`, ou `fivem-website-template_fwt-data` avec Compose). Puis :

```sh
# Sauvegarde (site arrêté pour une copie cohérente)
docker compose stop site
docker run --rm -v fivem-website-template_fwt-data:/data -v "$PWD":/backup alpine \
  tar czf /backup/fwt-backup-$(date +%F).tar.gz -C /data .
docker compose start site

# Restauration
docker compose stop site
docker run --rm -v fivem-website-template_fwt-data:/data -v "$PWD":/backup alpine \
  sh -c 'rm -rf /data/* && tar xzf /backup/fwt-backup-2026-12-06.tar.gz -C /data'
docker compose start site
```

Pour revenir à une version antérieure de la base seule, arrêtez le site et copiez l'un des fichiers `/data/backups/app-*.db` à la place de `/data/app.db`.

## Variables d'environnement

**Toutes facultatives.** Sans aucune, le site démarre avec le contenu de démonstration et l'assistant `/setup` fait le reste. Liste complète commentée : [`.env.example`](.env.example).

| Variable | Par défaut | Rôle |
| --- | --- | --- |
| `PORT` | `3000` | Port d'écoute |
| `HOST` | `0.0.0.0` | Interface d'écoute |
| `DATA_DIR` | `./data` (`/data` dans Docker) | Base, images envoyées, sauvegardes, secrets |
| `DATABASE_URL` | `file:<DATA_DIR>/app.db` | Fichier de la base SQLite |
| `SITE_URL` | adresse vue à l'installation | Adresse publique (liens canoniques, sitemap, redirection Discord) ; prime toujours |
| `TRUST_PROXY` | désactivé | `1` derrière un proxy de confiance seulement (lit `X-Forwarded-*`) |
| `AUTH_SECRET` | généré dans `DATA_DIR` | Secret de signature et de chiffrement (32 caractères aléatoires ou plus, par ex. `openssl rand -base64 32`) |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | saisis dans `/setup` | Application Discord (les deux ou aucun) |
| `ADMIN_DISCORD_IDS` | aucun | ID Discord des administrateurs, séparés par des virgules |
| `DISCORD_GUILD_ID` | aucun | Serveur Discord dont les rôles donnent accès |
| `DISCORD_ADMIN_ROLE_ID`, `DISCORD_EDITOR_ROLE_ID` | aucun | Rôles de ce serveur associés à administrateur / éditeur |
| `FIVEM_SERVER_CODE` | valeur des réglages | Code cfx.re des boutons « Jouer » et du statut |
| `UPLOAD_MAX_MB` | `8` | Taille maximale d'une image envoyée (25 mégapixels au plus, en plus) |

## Développement local

Prérequis : **Node.js 24** et npm.

```sh
git clone https://github.com/CGS-Group/fivem-website-template.git
cd fivem-website-template
npm install
npm run dev          # http://localhost:3000 (Vite + serveur, rechargement à chaud)
```

| Commande | Effet |
| --- | --- |
| `npm run dev` | Serveur de développement avec rechargement à chaud |
| `npm run build` | Build de production (client + serveur) |
| `npm start` | Lance le build de production (aucune variable nécessaire) |
| `npm test` | Tests du serveur (Vitest) |
| `npm run typecheck` | Vérification TypeScript |
| `cd tools/e2e && npm run admin-e2e` | Parcours de bout en bout de l'administration (Playwright, voir plus bas) |

Les données locales vont dans `./data` (ignoré par git).

`tools/e2e` contient le parcours de bout en bout de l'administration. Il a son propre `package.json` (Playwright seul) : l'application n'en dépend pas. Il démarre le build de production sur un port libre avec un `DATA_DIR` temporaire, se connecte en OWNER simulé (mode test uniquement, `NODE_ENV=test`), puis modifie et publie le titre du bandeau et le vérifie sur le site public, restaure une version, envoie une image et vérifie qu'elle est servie en WebP, enregistre l'adresse du site, crée et publie une page du règlement, et échoue à la moindre erreur dans la console du navigateur. Il n'écrit aucune capture d'écran.

```sh
npm run build
cd tools/e2e
npm install
npx playwright install chromium
npm run admin-e2e
```

Les contributions sont bienvenues : voir [CONTRIBUTING.md](CONTRIBUTING.md).

## Sécurité

Conseils de déploiement (HTTPS, `TRUST_PROXY`, sauvegardes) et signalement privé d'une faille : [SECURITY.md](SECURITY.md).

## Licence et crédits

- Code : [licence MIT avec la Commons Clause](LICENSE), © 2026 CGS Group. En bref :
  - **autorisé** : l'utiliser pour votre propre serveur (même si votre serveur gagne de l'argent, par exemple avec une boutique), le modifier à votre guise, partager gratuitement votre version modifiée ;
  - **obligatoire** : garder la mention indiquant que le modèle d'origine appartient à CGS Group, avec un lien vers ce dépôt ;
  - **interdit** : vendre le modèle ou un service qui repose dessus (copies payantes, installation payante, hébergement payant du site pour d'autres).
- Images du kit de presse Rockstar Games : **non couvertes** par la licence, voir [NOTICE.md](NOTICE.md).
- Polices : Bebas Neue et DM Sans, sous licence SIL Open Font License (`src/fonts/`).

Réalisé par **[CGS](https://github.com/CGS-Group)**, l'équipe derrière BrawlingBlock. Si ce modèle sert à votre serveur, une étoile sur le dépôt fait plaisir.
