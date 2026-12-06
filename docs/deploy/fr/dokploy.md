# Déployer sur Dokploy

[English](../dokploy.md) · [Retour au README](../../../README.fr.md)

[Dokploy](https://dokploy.com/) fait tourner l'image derrière son proxy Traefik, avec HTTPS automatique.

1. **Créer un service** : dans votre projet, *Create Service › Application*.
2. **Source** : **Docker**, image `ghcr.io/cgs-group/fivem-website-template:latest`, puis *Save*.
3. **Volume** : *Advanced › Volumes / Mounts › Add Volume* : type **Volume Mount**, nom `fwt-data`, chemin **`/data`**. Sans lui, votre contenu est perdu à chaque redéploiement.
4. **Environnement** (onglet *Environment*) :
   ```env
   TRUST_PROXY=1
   SITE_URL=https://jouer.mon-serveur.fr
   ```
   `TRUST_PROXY=1` est sans risque ici : le conteneur n'est joignable qu'à travers Traefik.
5. **Domaine** (onglet *Domains*) : ajoutez `jouer.mon-serveur.fr`, port du conteneur **3000**, HTTPS activé avec Let's Encrypt.
6. **Deploy**, puis onglet *Logs* : copiez la ligne `Code d'installation` et allez sur `https://jouer.mon-serveur.fr/setup`.

**Mise à jour** : *Deploy* à nouveau (l'image `latest` est retéléchargée), ou figez une version comme `:1.0.0`.

Variante : créez un service **Compose** et collez [`docker-compose.yml`](../../../docker-compose.yml) (retirez le bloc `ports:` et déclarez le domaine dans l'onglet *Domains*, service `site`, port 3000).
