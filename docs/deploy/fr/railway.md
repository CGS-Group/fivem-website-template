# Déployer sur Railway

[English](../railway.md) · [Retour au README](../../../README.fr.md)

[Railway](https://railway.com/) peut lancer l'image publiée ou construire le dépôt (un [`railway.json`](../../../railway.json) est fourni : build par le Dockerfile et contrôle de santé).

1. **Nouveau projet** : *Deploy from Docker Image* avec `ghcr.io/cgs-group/fivem-website-template:latest`, ou *Deploy from GitHub repo* avec votre fork (utilise `railway.json`).
2. **Volume** (obligatoire) : clic droit sur le service › *Attach Volume*, chemin **`/data`**. Sans lui, votre contenu est perdu à chaque déploiement.
3. **Variables** :
   ```env
   TRUST_PROXY=1
   SITE_URL=https://${{RAILWAY_PUBLIC_DOMAIN}}
   ```
   Railway définit lui-même `PORT` ; le site l'utilise. `TRUST_PROXY=1` est sans risque : le service n'est joignable qu'à travers le proxy de Railway.
4. **Réseau** : *Settings › Networking › Generate Domain* (ou ajoutez votre domaine, puis reportez-le dans `SITE_URL`).
5. Ouvrez les *Deploy Logs* : copiez la ligne `Code d'installation` et allez sur `https://<votre-domaine>/setup`.

**Mise à jour** : redéployez le service (image) ou poussez sur votre fork (dépôt).
