#!/bin/sh
# Point d'entrée de l'image : prépare le dossier des données puis lance le
# serveur sous l'utilisateur « node » (uid 1000), jamais sous root.
#
# Lancé en root (cas par défaut), il rend /data à l'utilisateur node : un
# volume neuf, un dossier de l'hôte (-v ./data:/data) ou une restauration
# faite en root fonctionnent sans réglage de droits. Lancé directement sous
# un autre utilisateur (docker run --user, Kubernetes, Pterodactyl), il ne
# change rien et le dossier doit déjà être inscriptible par cet utilisateur.
set -eu

DATA_DIR="${DATA_DIR:-/data}"

# Pterodactyl donne le port attribué au serveur dans SERVER_PORT.
if [ -n "${SERVER_PORT:-}" ]; then
  export PORT="$SERVER_PORT"
fi

if [ "$(id -u)" = "0" ]; then
  mkdir -p "$DATA_DIR"
  # Seulement ce qui n'appartient pas encore à node (rapide au redémarrage).
  # -h : un lien symbolique n'est jamais suivi (il ne peut pas servir à
  # changer le propriétaire d'un fichier hors de /data).
  find "$DATA_DIR" \( ! -user node -o ! -group node \) -exec chown -h node:node {} +
  chmod 700 "$DATA_DIR"
  export HOME=/home/node
  exec setpriv --reuid=node --regid=node --init-groups -- "$@"
fi

exec "$@"
