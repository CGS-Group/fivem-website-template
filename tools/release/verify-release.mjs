#!/usr/bin/env node
// Garde-fous de publication de l'image Docker, appelés par le job « verifier »
// de .github/workflows/release.yml avant toute construction.
//
//   node tools/release/verify-release.mjs --tag v1.2.3 [--commit HEAD] [--main origin/main] [--repo .]
//
// Refuse (code 1, message clair) si :
//   - l'étiquette n'est pas une version semver « vX.Y.Z » ou « vX.Y.Z-préversion »
//     (pas de métadonnées « + » : interdites dans une étiquette Docker) ;
//   - le commit étiqueté n'est pas un ancêtre de main (ou main lui-même) ;
//   - la version de package.json, à ce commit, diffère de celle de l'étiquette ;
//   - une version stable plus récente est déjà étiquetée (« latest » reculerait).
// Code 2 : erreur d'utilisation ou de git (référence absente, dépôt illisible).
//
// En cas de succès, écrit « version », « prerelease » et « sha » (commit
// résolu) dans $GITHUB_OUTPUT
// s'il est défini. Aucune dépendance : Node.js et git seulement.

import { execFileSync, spawnSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'

const SEMVER =
  /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?$/

class Refus extends Error {}
class Erreur extends Error {}

// Les messages peuvent contenir l'étiquette (choisie par qui la pousse) :
// échappée pour ne jamais former une commande de journal GitHub Actions.
function echapper(texte) {
  return String(texte).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')
}

function lireArguments(argv) {
  const options = { commit: 'HEAD', main: 'origin/main', repo: '.' }
  for (let i = 0; i < argv.length; i += 2) {
    const cle = argv[i]
    const valeur = argv[i + 1]
    if (!['--tag', '--commit', '--main', '--repo'].includes(cle) || valeur === undefined) {
      throw new Erreur(`argument inattendu : ${cle}`)
    }
    options[cle.slice(2)] = valeur
  }
  if (options.tag === undefined) throw new Erreur('--tag est obligatoire')
  return options
}

function git(repo, args) {
  return execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}

function resoudre(repo, ref, nom) {
  const r = spawnSync('git', ['-C', repo, 'rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { encoding: 'utf8' })
  if (r.status !== 0) throw new Erreur(`${nom} introuvable : ${ref}`)
  return r.stdout.trim()
}

function analyser(tag) {
  const m = SEMVER.exec(tag)
  if (!m) return null
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]), prerelease: m[4] !== undefined }
}

function comparer(a, b) {
  return a.major - b.major || a.minor - b.minor || a.patch - b.patch
}

function verifier({ tag, commit, main, repo }) {
  if (tag.length > 100) throw new Refus('étiquette trop longue (100 caractères au plus)')
  const semver = analyser(tag)
  if (!semver) {
    throw new Refus(
      `l'étiquette « ${tag} » n'est pas une version semver valide (attendu : v1.2.3 ou v1.2.3-rc.1). Rien n'est publié : supprimez cette étiquette.`,
    )
  }
  const version = tag.slice(1)

  const sha = resoudre(repo, commit, 'commit étiqueté')
  const shaMain = resoudre(repo, main, 'branche principale')
  const ancetre = spawnSync('git', ['-C', repo, 'merge-base', '--is-ancestor', sha, shaMain])
  if (ancetre.status === 1) {
    throw new Refus(`le commit ${sha} n'est pas sur ${main} : on ne publie que des commits fusionnés dans main.`)
  }
  if (ancetre.status !== 0) throw new Erreur(`git merge-base a échoué (code ${ancetre.status})`)

  let paquet
  try {
    paquet = JSON.parse(git(repo, ['show', `${sha}:package.json`]))
  } catch {
    throw new Erreur(`package.json illisible au commit ${sha}`)
  }
  if (paquet.version !== version) {
    throw new Refus(
      `la version de package.json (${paquet.version}) diffère de celle de l'étiquette (${version}) : montez la version dans package.json avant d'étiqueter.`,
    )
  }

  if (!semver.prerelease) {
    const plusRecentes = git(repo, ['tag', '--list', 'v*'])
      .split('\n')
      .filter((t) => t && t !== tag)
      .map((t) => ({ t, v: analyser(t) }))
      .filter(({ v }) => v && !v.prerelease && comparer(v, semver) > 0)
      .sort((a, b) => comparer(b.v, a.v))
    if (plusRecentes.length > 0) {
      throw new Refus(
        `la version ${plusRecentes[0].t} est déjà publiée et plus récente que ${tag} : « latest » reculerait.`,
      )
    }
  }

  return { version, prerelease: semver.prerelease, sha }
}

function principal() {
  const actions = process.env.GITHUB_ACTIONS === 'true'
  try {
    const options = lireArguments(process.argv.slice(2))
    const r = verifier(options)
    if (process.env.GITHUB_OUTPUT) {
      appendFileSync(process.env.GITHUB_OUTPUT, `version=${r.version}\nprerelease=${r.prerelease}\nsha=${r.sha}\n`)
    }
    console.log(`OK : version ${r.version}${r.prerelease ? ' (préversion, sans « latest »)' : ''}, commit ${r.sha} sur main, package.json à jour.`)
  } catch (e) {
    const code = e instanceof Refus ? 1 : 2
    const message = e instanceof Refus || e instanceof Erreur ? e.message : String(e)
    console.error(actions ? `::error::${echapper(message)}` : `Refusé : ${message}`)
    process.exit(code)
  }
}

principal()
