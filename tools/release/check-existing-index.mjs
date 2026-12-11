#!/usr/bin/env node
// Garde-fou du job « publier », juste avant de poser les étiquettes : si
// l'étiquette de version existe déjà sur le registre, elle doit désigner
// EXACTEMENT l'index qui va être poussé (même empreinte). C'est le cas d'une
// relance du job « publier » : l'index est reproductible, le reposer ne change
// rien. Sinon (images reconstruites par « Re-run all jobs », par exemple) :
// refus, une version publiée ne change jamais de contenu.
//
//   node tools/release/check-existing-index.mjs --ref ghcr.io/owner/image:1.2.3 --expected sha256:...
//
// Codes : 0 OK (étiquette absente ou identique) ; 1 refus (contenu différent) ;
// 2 erreur (registre illisible : on ne publie pas).
import { spawnSync } from 'node:child_process'
import { Erreur, deciderPublication, executer, lireInspection } from './lib.mjs'

await executer(() => {
  const args = process.argv.slice(2)
  const options = {}
  for (let i = 0; i < args.length; i += 2) {
    if (!['--ref', '--expected'].includes(args[i]) || args[i + 1] === undefined) throw new Erreur(`argument inattendu : ${args[i]}`)
    options[args[i].slice(2)] = args[i + 1]
  }
  if (options.ref === undefined || options.expected === undefined) throw new Erreur('--ref et --expected sont obligatoires')
  const r = spawnSync('docker', ['buildx', 'imagetools', 'inspect', options.ref, '--format', '{{json .Manifest}}'], { encoding: 'utf8' })
  if (r.error) throw new Erreur(`docker introuvable : ${r.error.message}`)
  const existante = lireInspection({ ref: options.ref, statut: r.status, sortie: r.stdout, erreur: r.stderr })
  const decision = deciderPublication(options.expected, existante)
  return decision === 'nouvelle'
    ? `OK : ${options.ref} n'existe pas encore, l'index ${options.expected} va être publié.`
    : `OK : ${options.ref} désigne déjà l'index ${options.expected} (même contenu) : le reposer ne change rien.`
})
