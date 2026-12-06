# Déployer sur Coolify

[English](../coolify.md) · [Retour au README](../../../README.fr.md)

[Coolify](https://coolify.io/) fait tourner l'image derrière son proxy, avec HTTPS automatique.

1. **Nouvelle ressource** : dans votre projet, *+ New › Docker Image*.
2. **Image** : `ghcr.io/cgs-group/fivem-website-template:latest`.
3. **Réseau** : *Ports Exposes* = **3000**. *Domains* = `https://jouer.mon-serveur.fr` (Coolify obtient le certificat).
4. **Stockage** (*Persistent Storage › + Add › Volume Mount*) : nom `fwt-data`, chemin de destination **`/data`**. Sans lui, votre contenu est perdu à chaque redéploiement.
5. **Variables d'environnement** :
   ```env
   TRUST_PROXY=1
   SITE_URL=https://jouer.mon-serveur.fr
   ```
   `TRUST_PROXY=1` est sans risque tant que le port 3000 n'est pas aussi publié sur l'hôte (*Ports Mappings* laissé vide).
6. **Deploy**, puis les *Logs* : copiez la ligne `Code d'installation` et allez sur `https://jouer.mon-serveur.fr/setup`.

L'image intègre un contrôle de santé sur `/api/health`, que Coolify utilise automatiquement.

**Mise à jour** : *Redeploy* (retélécharge `latest`), ou figez une version comme `:1.0.0`.

Variante : *+ New › Docker Compose Empty* et collez [`docker-compose.yml`](../../../docker-compose.yml) en retirant le bloc `ports:`.
