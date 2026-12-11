# Déployer sur un VPS (Debian / Ubuntu) avec `install.sh`

[English](../vps.md) · [Retour au README](../../../README.fr.md)

Une commande installe Docker, le site et [Caddy](https://caddyserver.com/) (HTTPS automatique avec Let's Encrypt).

## Avant de commencer

- Un serveur Debian 11+ ou Ubuntu 22.04+ avec un accès root (1 Go de RAM suffit).
- Un domaine ou sous-domaine (par exemple `jouer.mon-serveur.fr`) dont l'enregistrement DNS `A` (et `AAAA` en IPv6) pointe vers l'IP du serveur.
- Les ports **80** et **443** ouverts (y compris dans le pare-feu de votre hébergeur).

## Installer

```sh
curl -fsSL https://raw.githubusercontent.com/CGS-Group/fivem-website-template/main/install.sh -o install.sh
less install.sh                      # facultatif : le lire d'abord
sudo bash install.sh jouer.mon-serveur.fr
```

Sans argument, le script demande le domaine. Il :

1. installe Docker avec le script officiel (`get.docker.com`) s'il manque ;
2. écrit `/opt/fivem-website-template/docker-compose.yml` (site + Caddy) et `.env` (`DOMAIN=…`) ; si un `docker-compose.yml` existant diffère (modifié à la main ou écrit par une version précédente), il est gardé sous `docker-compose.yml.bak-<date>` : les variables de son bloc `environment:` ne sont pas reprises, recopiez-les dans `.env` ;
3. ouvre les ports 80/443 si `ufw` est actif ;
4. télécharge les images, les démarre et affiche l'adresse et le **code d'installation**.

Ouvrez `https://jouer.mon-serveur.fr/setup` et suivez l'assistant ([Premier lancement](../../../README.fr.md#premier-lancement-et-code-dinstallation)).

## Commandes courantes

À lancer depuis `/opt/fivem-website-template` :

| Action | Commande |
| --- | --- |
| Journaux (code d'installation, erreurs) | `docker compose logs site` |
| Mise à jour | `docker compose pull && docker compose up -d` |
| Redémarrage | `docker compose restart site` |
| Arrêt / démarrage | `docker compose stop` / `docker compose up -d` |
| Changer de domaine | `sudo bash install.sh nouveau-domaine.fr` |

Pour ajouter des variables facultatives (voir [`.env.example`](../../../.env.example)), ajoutez-les dans `/opt/fivem-website-template/.env` (une ligne `NOM=valeur` par variable), puis `docker compose up -d`. Le site reçoit toutes les variables de ce fichier, et relancer `install.sh` les conserve. Ne modifiez pas `docker-compose.yml` : `install.sh` le réécrit.

## En cas de problème

- **Pas de certificat HTTPS** : vérifiez que le domaine pointe vers le serveur (`getent hosts jouer.mon-serveur.fr`) et que les ports 80/443 sont joignables depuis Internet, puis `docker compose logs caddy`.
- **La connexion Discord échoue** : l'URL de redirection du portail Discord doit être exactement `https://jouer.mon-serveur.fr/api/auth/callback/discord`.
- **Données** : tout est dans le volume Docker `fivem-website-template_fwt-data` (voir [Sauvegarder et restaurer](../../../README.fr.md#sauvegarder-et-restaurer)).
