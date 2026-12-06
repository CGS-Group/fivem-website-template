# Déployer sur Pterodactyl

[English](../pterodactyl.md) · [Retour au README](../../../README.fr.md)

Un egg est fourni : [`pterodactyl-egg.json`](../pterodactyl-egg.json). Il lance l'image Docker officielle (rien n'est compilé sur votre node) et range les données dans l'espace du serveur (`/home/container/data`).

## Importer l'egg (administrateur du panel)

1. *Admin › Nests* : choisissez un nest (ou créez-en un, par exemple « Sites web »), puis **Import Egg** avec `pterodactyl-egg.json`.
2. Si votre configuration de Wings restreint les images, autorisez `ghcr.io/cgs-group/fivem-website-template:latest`.

## Créer le serveur

1. *Admin › Servers › Create New*, egg **FiveM Website Template**.
2. **Allocation** : le port utilisé par les visiteurs (le site écoute automatiquement sur le port attribué).
3. **Ressources** : 512 Mo de RAM et 1 Go de disque suffisent pour commencer.
4. Démarrez le serveur. La console affiche `Code d'installation : XXXX-XXXX` : ouvrez `http://<ip-du-node>:<port>/setup` et suivez l'assistant.

## HTTPS et adresse

Pterodactyl expose le port attribué directement, en HTTP. Pour un site public :

- placez devant un proxy avec certificat (voir [reverse-proxy.md](reverse-proxy.md)), mettez la variable **Behind a reverse proxy** à `1` seulement si le port attribué n'est plus joignable directement, et renseignez **Site address** avec `https://votre-domaine` ;
- lancez l'assistant `/setup` depuis l'adresse HTTPS définitive, pour qu'il enregistre la bonne adresse (modifiable ensuite dans *Administration › Réglages du site*).

## À savoir

- **Mise à jour** : redémarrez le serveur ; Wings retélécharge l'image s'il est configuré pour (sinon `docker pull ghcr.io/cgs-group/fivem-website-template:latest` sur le node).
- **Sauvegardes** : les sauvegardes de Pterodactyl incluent `/home/container/data` (base, images envoyées, secrets).
- Le processus tourne sous l'utilisateur du conteneur Pterodactyl ; rien n'est écrit hors de `/home/container`.
