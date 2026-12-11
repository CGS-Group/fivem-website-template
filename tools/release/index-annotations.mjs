#!/usr/bin/env node
// Annotations de l'index multi-architecture, une par ligne (« index:clé=valeur »),
// calculées uniquement à partir du commit étiqueté : deux exécutions pour la
// même version donnent les mêmes annotations, donc le même index (voir
// annotationsIndex dans lib.mjs). Appelé par assemble-index.sh.
//
//   GITHUB_SERVER_URL=https://github.com GITHUB_REPOSITORY=owner/repo \
//     node tools/release/index-annotations.mjs --version 1.2.3 --commit <sha> [--repo .]
//
// Codes : 0 OK (annotations sur la sortie standard) ; 2 erreur.
import { execFileSync } from 'node:child_process'
import { Erreur, annotationsIndex, executer } from './lib.mjs'

await executer(() => {
  const args = process.argv.slice(2)
  const options = { repo: '.' }
  for (let i = 0; i < args.length; i += 2) {
    if (!['--version', '--commit', '--repo'].includes(args[i]) || args[i + 1] === undefined) throw new Erreur(`argument inattendu : ${args[i]}`)
    options[args[i].slice(2)] = args[i + 1]
  }
  if (options.version === undefined || options.commit === undefined) throw new Erreur('--version et --commit sont obligatoires')
  if (!/^[0-9a-f]{40}$/.test(options.commit)) throw new Erreur(`commit invalide : ${options.commit}`)
  let ligne
  try {
    // %H : commit résolu (doit être celui demandé) ; %ct : date du committer
    // (secondes Unix), fixée une fois pour toutes dans le commit.
    ligne = execFileSync('git', ['-C', options.repo, 'log', '-1', '--format=%H %ct', `${options.commit}^{commit}`], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim()
  } catch {
    throw new Erreur(`commit introuvable dans le dépôt : ${options.commit}`)
  }
  const [sha, date] = ligne.split(' ')
  if (sha !== options.commit || !/^\d+$/.test(date ?? '')) throw new Erreur(`date du commit ${options.commit} illisible`)
  return annotationsIndex({
    version: options.version,
    revision: sha,
    dateCommit: Number(date),
    serveur: process.env.GITHUB_SERVER_URL ?? '',
    depot: process.env.GITHUB_REPOSITORY ?? '',
  }).join('\n')
})
