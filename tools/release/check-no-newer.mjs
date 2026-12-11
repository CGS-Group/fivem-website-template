#!/usr/bin/env node
// Refait, juste avant de poser les étiquettes (job « publier » de
// release.yml), le contrôle « aucune version stable plus récente n'est déjà
// publiée », sur les étiquettes ACTUELLES du dépôt distant : l'approbation
// peut avoir attendu des jours, et une autre version être sortie entre-temps.
//
//   node tools/release/check-no-newer.mjs --tag v1.2.3 [--remote origin]
//
// Codes : 0 OK ; 1 refus (version plus récente, étiquette invalide) ;
// 2 erreur (dépôt distant illisible : on ne publie pas).
import { execFileSync } from 'node:child_process'
import { Erreur, executer, etiquettesLsRemote, refuserSiPlusRecente } from './lib.mjs'

await executer(() => {
  const args = process.argv.slice(2)
  const options = { remote: 'origin' }
  for (let i = 0; i < args.length; i += 2) {
    if (!['--tag', '--remote'].includes(args[i]) || args[i + 1] === undefined) throw new Erreur(`argument inattendu : ${args[i]}`)
    options[args[i].slice(2)] = args[i + 1]
  }
  if (options.tag === undefined) throw new Erreur('--tag est obligatoire')
  let sortie
  try {
    sortie = execFileSync('git', ['ls-remote', '--tags', options.remote], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  } catch {
    throw new Erreur(`étiquettes du dépôt distant illisibles (${options.remote}) : rien n'est publié.`)
  }
  const etiquettes = etiquettesLsRemote(sortie)
  refuserSiPlusRecente(options.tag, etiquettes)
  return `OK : aucune version stable plus récente que ${options.tag} parmi ${etiquettes.length} étiquettes distantes.`
})
