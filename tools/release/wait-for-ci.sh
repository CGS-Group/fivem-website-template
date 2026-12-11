#!/bin/sh
# Attend que la CI (.github/workflows/ci.yml) ait réussi sur un commit précis
# de main, avant toute publication de l'image. Lecture seule (API GitHub).
#
#   REPO=CGS-Group/fivem-website-template SHA=<40 caractères> sh tools/release/wait-for-ci.sh
#
# Variables : REPO, SHA (obligatoires) ; WORKFLOW (ci.yml), TIMEOUT en
# secondes (1800), INTERVAL en secondes (30). Authentification : celle de gh
# (GH_TOKEN dans le workflow, jeton en lecture seule).
#
# Seule compte une exécution déclenchée par un push sur main (le fichier de CI
# est alors celui de main, jamais celui d'une pull request) dont TOUS les jobs
# ont réussi (aucun ignoré). Il faut donc étiqueter le commit où main pointait
# après la fusion, pas un commit intermédiaire.
#
# Codes : 0 CI verte ; 1 CI en échec, absente ou trop longue ; 2 usage.
set -eu

WORKFLOW="${WORKFLOW:-ci.yml}"
TIMEOUT="${TIMEOUT:-1800}"
INTERVAL="${INTERVAL:-30}"

erreur() {
  if [ "${GITHUB_ACTIONS:-}" = true ]; then echo "::error::$1" >&2; else echo "Refusé : $1" >&2; fi
}

# Valeur entière conforme au motif (ERE) : grep -x validerait chaque ligne
# séparément, donc tout saut de ligne est d'abord refusé.
conforme() {
  case $2 in *'
'*) return 1 ;; esac
  printf '%s' "$2" | grep -Eqx -- "$1"
}

conforme '[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+' "${REPO:-}" || { erreur "REPO invalide"; exit 2; }
conforme '[0-9a-f]{40}' "${SHA:-}" || { erreur "SHA invalide (40 caractères hexadécimaux attendus)"; exit 2; }
conforme '[A-Za-z0-9_.-]+\.ya?ml' "$WORKFLOW" || { erreur "WORKFLOW invalide"; exit 2; }

debut=$(date +%s)
while :; do
  runs=$(gh api "repos/$REPO/actions/workflows/$WORKFLOW/runs?head_sha=$SHA&event=push&branch=main&per_page=50")
  total=$(printf '%s' "$runs" | jq '.workflow_runs | length')
  en_cours=$(printf '%s' "$runs" | jq '[.workflow_runs[] | select(.status != "completed")] | length')
  reussie=$(printf '%s' "$runs" | jq -r '[.workflow_runs[] | select(.status == "completed" and .conclusion == "success")] | sort_by(.run_started_at) | last | .id // empty')

  if [ -n "$reussie" ]; then
    jobs=$(gh api "repos/$REPO/actions/runs/$reussie/jobs?per_page=100")
    nb=$(printf '%s' "$jobs" | jq '.jobs | length')
    ko=$(printf '%s' "$jobs" | jq -r '[.jobs[] | select(.conclusion != "success") | "\(.name) (\(.conclusion))"] | join(", ")')
    if [ "$nb" -gt 0 ] && [ -z "$ko" ]; then
      echo "CI verte sur $SHA : exécution $reussie, $nb jobs réussis."
      exit 0
    fi
    erreur "l'exécution $reussie de $WORKFLOW est marquée réussie mais des jobs n'ont pas réussi : ${ko:-aucun job}"
    exit 1
  fi

  if [ "$total" -gt 0 ] && [ "$en_cours" -eq 0 ]; then
    conclusions=$(printf '%s' "$runs" | jq -r '[.workflow_runs[].conclusion] | join(", ")')
    erreur "la CI ($WORKFLOW) a échoué sur $SHA ($conclusions) : rien n'est publié."
    exit 1
  fi

  ecoule=$(( $(date +%s) - debut ))
  if [ "$ecoule" -ge "$TIMEOUT" ]; then
    if [ "$total" -eq 0 ]; then
      erreur "aucune exécution de $WORKFLOW sur main pour $SHA après ${TIMEOUT} s : étiquetez le commit de main qui a sa CI (le dernier commit d'une fusion)."
    else
      erreur "la CI ($WORKFLOW) tourne encore sur $SHA après ${TIMEOUT} s : relancez ce workflow une fois la CI terminée."
    fi
    exit 1
  fi
  echo "CI pas encore terminée sur $SHA ($total exécution(s), $en_cours en cours) : nouvel essai dans ${INTERVAL} s."
  sleep "$INTERVAL"
done
