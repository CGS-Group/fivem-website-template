#!/usr/bin/env bash
# Assemble l'index multi-architecture à partir des images poussées par
# empreinte, pose les étiquettes et écrit l'empreinte de l'index. Utilisé par
# le job « publier » de release.yml (ghcr.io) ET par le job « docker » de
# ci.yml (registre local éphémère) : la pull request exerce le même code.
#
# Variables (toutes obligatoires) :
#   IMAGE                        image sans étiquette (ghcr.io/owner/nom)
#   VERSION                      version sans « v » (1.2.3, 1.2.3-rc.1)
#   COMMIT                       commit étiqueté (40 caractères hexadécimaux)
#   DIGESTS_DIR                  dossier : un fichier vide par image, nommé par
#                                son empreinte sha256 (64 caractères)
#   EXPECTED_PLATFORMS           plateformes attendues, triées, séparées par
#                                des virgules (linux/amd64,linux/arm64)
#   DOCKER_METADATA_OUTPUT_JSON  sortie JSON de docker/metadata-action (seules
#                                ses « tags » servent ; ses annotations, non
#                                reproductibles, sont ignorées)
# Sortie : « digest=sha256:... » dans $GITHUB_OUTPUT s'il est défini.
#
# Reproductible : annotations tirées du commit seul (index-annotations.mjs),
# sources dans un ordre fixe. L'index est d'abord calculé sans rien pousser
# (--dry-run) ; si l'étiquette de version existe déjà, elle doit désigner le
# même index (check-existing-index.mjs), sinon rien n'est posé. Après la
# pose, l'empreinte publiée doit être celle calculée.
set -euo pipefail
export LC_ALL=C

ici="$(cd "$(dirname "$0")" && pwd)"
erreur() { echo "::error::$1" >&2; exit 1; }

for v in IMAGE VERSION COMMIT DIGESTS_DIR EXPECTED_PLATFORMS DOCKER_METADATA_OUTPUT_JSON; do
  [ -n "${!v:-}" ] || erreur "variable $v absente"
done
[[ "$COMMIT" =~ ^[0-9a-f]{40}$ ]] || erreur "commit invalide"
[[ "$IMAGE" =~ ^[a-z0-9.:-]+(/[a-z0-9._-]+)+$ ]] || erreur "nom d'image invalide"

# Sources : ordre du glob avec LC_ALL=C, donc fixe pour les mêmes empreintes.
sources=()
for f in "$DIGESTS_DIR"/*; do
  nom="$(basename "$f")"
  printf '%s' "$nom" | grep -Eqx '[0-9a-f]{64}' || erreur "fichier d'empreinte inattendu"
  sources+=("$IMAGE@sha256:$nom")
done
IFS=, read -ra plateformes <<< "$EXPECTED_PLATFORMS"
[ "${#sources[@]}" -eq "${#plateformes[@]}" ] \
  || erreur "attendu ${#plateformes[@]} image(s) ($EXPECTED_PLATFORMS), reçu ${#sources[@]}"

tags=()
while IFS= read -r t; do tags+=(-t "$t"); done < <(jq -r '.tags[]' <<< "$DOCKER_METADATA_OUTPUT_JSON")
jq -e --arg t "$IMAGE:$VERSION" '.tags | index($t) != null' <<< "$DOCKER_METADATA_OUTPUT_JSON" > /dev/null \
  || erreur "l'étiquette de version $VERSION manque parmi les étiquettes calculées"

lignes="$(node "$ici/index-annotations.mjs" --version "$VERSION" --commit "$COMMIT")"
annotations=()
while IFS= read -r a; do annotations+=(--annotation "$a"); done <<< "$lignes"
[ "${#annotations[@]}" -eq 16 ] || erreur "annotations inattendues"

echo "Étiquettes : ${tags[*]}"
echo "Annotations :"
printf '  %s\n' "$lignes"

# Index calculé sans rien pousser : --dry-run affiche les octets exacts qui
# seraient poussés (suivis d'un saut de ligne, retiré par $(...)).
index="$(docker buildx imagetools create --dry-run "${tags[@]}" "${annotations[@]}" "${sources[@]}")"
attendue="sha256:$(printf '%s' "$index" | sha256sum | cut -d' ' -f1)"
echo "Index calculé : $attendue"

node "$ici/check-existing-index.mjs" --ref "$IMAGE:$VERSION" --expected "$attendue"

docker buildx imagetools create "${tags[@]}" "${annotations[@]}" "${sources[@]}"

manifest="$(docker buildx imagetools inspect "$IMAGE:$VERSION" --format '{{json .Manifest}}')"
digest="$(jq -r .digest <<< "$manifest")"
printf '%s' "$digest" | grep -Eqx 'sha256:[0-9a-f]{64}' || erreur "empreinte d'index invalide"
[ "$digest" = "$attendue" ] || erreur "l'index publié ($digest) n'est pas celui calculé ($attendue)"
publiees="$(jq -r '[.manifests[] | .platform // empty | select(.os != "unknown") | "\(.os)/\(.architecture)"] | sort | join(",")' <<< "$manifest")"
[ "$publiees" = "$EXPECTED_PLATFORMS" ] || erreur "plateformes inattendues : $publiees"

if [ -n "${GITHUB_OUTPUT:-}" ]; then echo "digest=$digest" >> "$GITHUB_OUTPUT"; fi
echo "Publié : $IMAGE:$VERSION ($digest, $publiees)"
