# Sécurité

[English](SECURITY.md) · Français

## Signaler une faille

Merci de ne **pas** ouvrir d'issue publique pour une faille de sécurité.

Utilisez le signalement privé de GitHub : onglet **Security** du dépôt, puis
**Report a vulnerability** (« Private vulnerability reporting »). Décrivez :

- la version (commit ou étiquette) et le mode de déploiement (Docker, Node,
  proxy utilisé) ;
- les étapes pour reproduire, l'impact constaté ;
- si possible, une piste de correctif.

Nous accusons réception sous 7 jours et vous tenons informé jusqu'au
correctif. Une fois celui-ci publié, la faille est décrite dans un avis de
sécurité GitHub, avec votre nom si vous le souhaitez.

## Versions prises en charge

| Version | Correctifs de sécurité |
| --- | --- |
| Dernière version publiée (branche `main`) | oui |
| Versions antérieures | non : mettez à jour |

Le projet est un modèle auto-hébergé : chaque exploitant applique lui-même les
mises à jour (`docker compose pull && docker compose up -d`, ou `git pull`
puis reconstruction de sa propre image).

## Bonnes pratiques de déploiement

### HTTPS et adresse publique

- Servez toujours le site en **HTTPS**, derrière un proxy (Caddy, Traefik,
  nginx…) qui gère le certificat.
- L'adresse publique du site est **enregistrée à l'installation** : celle
  utilisée pour l'assistant `/setup` (lancez-le depuis votre domaine en
  HTTPS). Ensuite, liens canoniques, sitemap, URL de retour de Discord et
  contrôle d'origine n'utilisent plus l'en-tête `Host` envoyé par le client.
  Seul le propriétaire (OWNER) peut la modifier dans les réglages (un ADMIN
  ne peut pas basculer le site vers une origine qu'il contrôle et bloquer le
  propriétaire) ; ensuite, les écritures ne sont acceptées que depuis la
  nouvelle adresse. **`SITE_URL`** (ex. `https://mon-serveur.fr`), si elle
  est définie, prime toujours et permet de reprendre la main après une
  adresse erronée.
- En HTTPS, les cookies de session sont `Secure` (préfixe `__Secure-`),
  `HttpOnly` et `SameSite=Lax`, et l'en-tête HSTS est envoyé
  (`max-age=31536000`). Ajoutez `includeSubDomains` ou `preload` dans votre
  proxy seulement si tout votre domaine est en HTTPS.

### Proxy et `TRUST_PROXY`

- N'activez `TRUST_PROXY=1` que si le serveur n'est joignable **que** par
  votre proxy (port 3000 non exposé publiquement, ou pare-feu). Sinon, un
  client peut falsifier son adresse IP et l'adresse du site.
- Avec `TRUST_PROXY=1`, l'IP retenue est la **dernière** valeur de
  `X-Forwarded-For` (celle ajoutée par votre proxy). Configurez le proxy pour
  qu'il ajoute ou remplace cet en-tête (comportement par défaut de Caddy et
  Traefik ; avec nginx :
  `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`).
- Derrière plusieurs proxys (CDN puis proxy local), toutes les requêtes
  peuvent sembler venir du même proxy : les limites de débit par IP
  s'appliquent alors à tous les visiteurs ensemble.

### Installation

- Le **code d'installation** n'est affiché que dans les journaux du serveur :
  ne partagez pas ces journaux tant que `/setup` n'est pas terminé.
- Terminez l'installation juste après le premier démarrage. Une fois le
  propriétaire désigné, `/setup` n'existe plus, définitivement, hors mode
  secours ci-dessous (étape « application Discord » seule).
- Ne définissez jamais `NODE_ENV=test` en production (connexion simulée des
  tests automatisés ; elle reste de toute façon fermée hors boucle locale).

### Données et sauvegardes

- Le volume **`/data`** contient tout l'état du site : base SQLite
  (`app.db`), `secrets.json` (secret de session et code d'installation),
  images envoyées (`uploads/`) et sauvegardes automatiques (`backups/`, les
  5 dernières, faites avant chaque migration).
- Sauvegardez régulièrement `/data` **hors du serveur**, et protégez ces
  sauvegardes comme des secrets : `secrets.json` permet de signer des
  sessions et de déchiffrer le secret de l'application Discord.
- `AUTH_SECRET` peut être fourni par l'environnement (gestionnaire de
  secrets) : il n'est alors jamais écrit sur le disque. Le changer (ou perdre
  `secrets.json`) déconnecte tout le monde, et le secret de l'application
  Discord enregistré ne se déchiffre plus : plus personne ne peut se
  connecter. Le serveur démarre alors en **mode secours** : il affiche dans
  ses journaux un **code de secours** (tiré à chaque démarrage, jamais écrit
  sur le disque ; même format et mêmes protections que le code
  d'installation : essais limités, comparaison à temps constant), et `/setup`
  rouvre **uniquement** son étape « application Discord », pour ressaisir le
  Client ID et le Client Secret, rechiffrés avec le secret du moment. Rien
  d'autre n'est rouvert (ni désignation du propriétaire, ni adresse du site).
  Après la ressaisie, le mode reste ouvert (même code, mêmes limites) tant
  qu'aucune connexion Discord n'a réussi, pour corriger une erreur ; il se
  referme à la première session créée. La ressaisie est inscrite au journal
  d'activité. Ne partagez pas les journaux
  tant que le mode secours est ouvert.
- Si vous définissez `AUTH_SECRET` vous-même, prenez une valeur aléatoire,
  par exemple la sortie de `openssl rand -base64 32`. Une valeur de moins
  de 32 caractères est refusée : le serveur ne démarre pas. Une valeur assez
  longue mais triviale (moins de 4 caractères distincts, motif répété, suite
  comme `abcd…` ou `1234…`, blocs d'un même caractère comme `aaaabbbb…`,
  valeur d'exemple comme `change-me` ou `dev-secret`) démarre
  quand même, pour qu'une mise à jour ne casse jamais une installation, mais
  un avertissement fort s'affiche à chaque démarrage (le secret lui-même
  n'est jamais écrit dans les journaux) : remplacez-la (cela déclenche le
  mode secours ci-dessus).
- Autre possibilité : fournir `DISCORD_CLIENT_ID` et `DISCORD_CLIENT_SECRET`
  par l'environnement. Ils priment sur les valeurs enregistrées, et le mode
  secours reste fermé.
- Le serveur tourne sous un utilisateur non root (`node`, uid 1000) ; seul
  `/data` est inscriptible. Le point d'entrée de l'image démarre en root le
  seul temps de rendre `/data` à cet utilisateur (sans suivre les liens
  symboliques), puis abandonne ses droits. Les fichiers créés par le serveur
  sont privés (droits 600, dossiers 700).
- Avec un dossier de l'hôte monté sur `/data` (`-v ./data:/data`), ses
  fichiers appartiennent à l'**uid 1000 de l'hôte** après le premier
  démarrage, quel que soit l'utilisateur qui le porte (souvent le premier
  compte créé). Restreignez l'accès au dossier lui-même sur l'hôte, et lancez
  vos sauvegardes en root ou sous cet uid.
- Les fichiers compose fournis (`docker-compose.yml`,
  `docker-compose.caddy.yml` et celui qu'écrit `install.sh`) durcissent le
  conteneur du site : `no-new-privileges`, système de fichiers racine en
  lecture seule (seuls `/data` et un `/tmp` en mémoire de 64 Mo sont
  inscriptibles : `DATA_DIR` et le fichier de `DATABASE_URL` doivent donc
  rester sous `/data`),
  toutes les capacités retirées sauf les cinq dont le point d'entrée a besoin
  en root (`CHOWN`, `DAC_OVERRIDE`, `FOWNER`, `SETUID`, `SETGID`) ; le
  processus du serveur n'en a aucune. La CI démarre l'image avec exactement
  ces options, et vérifie que chacune des cinq est nécessaire. Reprenez-les
  si vous écrivez votre propre fichier compose.

### Comptes et rôles

- Donnez le rôle ADMIN avec parcimonie : un ADMIN gère les réglages et les
  rôles EDITOR. Seul un propriétaire (OWNER) nomme ou retire un ADMIN, et le
  dernier propriétaire ne peut pas être retiré.
- Les rôles sont recalculés à chaque connexion et à chaque démarrage du
  serveur, avec la configuration du moment (`ADMIN_DISCORD_IDS`, rôles du
  serveur Discord). Sans aucune source automatique, le rôle d'un compte est
  celui donné dans **Administration › Utilisateurs**. Dès que le rôle d'un
  compte baisse (dans l'administration, à la connexion ou au démarrage), ses
  sessions sont fermées.
- Les sessions ont une durée de vie absolue et ne sont jamais prolongées :
  7 jours, ou 24 h quand le rôle vient des rôles du serveur Discord (lus
  seulement à la connexion). Un rôle retiré sur Discord cesse donc de
  compter dans les 24 h.
- Pour retirer un rôle tout de suite, le propriétaire rétrograde le compte
  dans **Administration › Utilisateurs** : les rôles du serveur Discord
  mémorisés à sa dernière connexion sont oubliés et ses sessions sont
  fermées. L'effet est immédiat sur les sessions, mais pas durable : les
  rôles sont relus à la prochaine connexion, et le rôle revient si le membre
  l'a toujours sur Discord. Pour un retrait durable, retirez le rôle sur
  Discord. Un compte listé dans `ADMIN_DISCORD_IDS` ne se
  rétrograde pas là : retirez-le de la variable et redémarrez le serveur.

### Données conservées

- À chaque connexion Discord, le site enregistre : l'identifiant Discord du
  compte, son nom affiché et l'adresse de son avatar, une adresse technique
  non routable (`<identifiant Discord>@discord.invalid`), la date de la
  dernière connexion, son rôle, les jetons d'accès et de renouvellement
  Discord (chiffrés) et, si un serveur Discord est configuré, les
  identifiants de ses rôles sur ce serveur. Chaque session garde aussi le
  navigateur utilisé (user agent) et l'adresse IP (l'adresse IPv4, ou le
  préfixe /64 d'une adresse IPv6). Rien d'autre n'est collecté (ni e-mail,
  ni mot de passe).
- Les sessions expirées sont supprimées au démarrage, puis une fois par
  jour. Les écritures dans l'administration sont inscrites au journal
  d'activité avec leur auteur.
- Pour supprimer un compte, le propriétaire utilise **Administration ›
  Utilisateurs › Supprimer** (ni son propre compte, ni un autre
  propriétaire). Le compte, ses sessions et sa liaison Discord sont
  effacés ; les contenus qu'il a modifiés restent, sans auteur ; le journal
  d'activité garde la trace de la suppression, sans le nom du compte, et ce
  nom est retiré des entrées qui le concernaient. Les sauvegardes
  automatiques de `backups/` (les 5 dernières) le contiennent encore jusqu'à
  leur remplacement, tout comme vos propres sauvegardes hors du serveur. Le
  compte est recréé si la personne se reconnecte, et retrouve son rôle s'il
  est encore listé dans `ADMIN_DISCORD_IDS` ou a encore un rôle du serveur
  Discord configuré : pour retirer l'accès, retirez l'identifiant de la
  variable ou le rôle sur Discord.

## Mesures en place

- Pages et API : CSP stricte (`script-src 'self'`, aucun script en ligne),
  pages jamais encadrées hors aperçu de l'administration, `nosniff`,
  `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`.
- Écritures : origine vérifiée (en-tête `Origin` obligatoire), rôle vérifié
  dans chaque route, limites de débit (connexion, installation, écritures,
  envois d'images, recherche), corps JSON limité à 1 Mo.
- Contenu : schémas stricts, documents du règlement et des pages légales
  assainis à l'écriture (liens `http(s)`/`mailto`/relatifs seulement, vidéos
  YouTube seulement), revérifiés à l'affichage.
- Images : type réel vérifié (signature), SVG refusé, ré-encodage WebP
  (métadonnées retirées), taille (`UPLOAD_MAX_MB`) et nombre de pixels
  (25 mégapixels) plafonnés, une image traitée à la fois, noms aléatoires.
- Appels sortants (statut FiveM, membres Discord) : hôtes fixes, codes
  validés, redirections refusées, délai et taille de réponse bornés, cache de
  60 s. Le navigateur des visiteurs ne contacte ni FiveM ni Discord.
- Chaîne d'approvisionnement : les dépendances viennent du registre npm,
  verrouillées par `package-lock.json`. Une exception, normale avec Prisma :
  le moteur de migration (un binaire natif) est téléchargé par le script
  d'installation de `@prisma/engines` depuis les serveurs de Prisma pendant
  le **build** de l'image, hors du lockfile. Rien n'est téléchargé au
  démarrage du conteneur (la CI le démarre sans aucun réseau). L'image Caddy
  des fichiers compose est épinglée par version et empreinte.
- Image Docker : publiée seulement depuis une étiquette de version sur `main`,
  après une CI verte sur ce commit et l'approbation d'un mainteneur ; chaque
  architecture construite sur son propre runner natif, outils de build et
  actions épinglés par empreinte ; provenance signée jointe à l'image
  (vérifiable avec `gh attestation verify`, voir le README).
