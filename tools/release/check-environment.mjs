#!/usr/bin/env node
// Vérifie que l'environnement « release » existe et exige un approbateur.
// Sans lui, GitHub créerait l'environnement à la volée, SANS protection, au
// premier passage du job « publier », qui poserait les étiquettes sans
// approbation. Lecture seule ; GITHUB_TOKEN avec « actions: read » suffit.
//
//   REPO=CGS-Group/fivem-website-template GH_TOKEN=... node tools/release/check-environment.mjs
//
// Codes : 0 OK ; 1 refus (absent, sans approbateur, erreur d'API : dans le
// doute, on ne publie pas) ; 2 usage.
import { Erreur, Refus, executer, evaluerEnvironnement } from './lib.mjs'

await executer(async () => {
  const repo = process.env.REPO ?? ''
  const jeton = process.env.GH_TOKEN ?? ''
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) throw new Erreur('REPO invalide')
  if (!jeton) throw new Erreur('GH_TOKEN manquant')
  let reponse
  try {
    reponse = await fetch(`https://api.github.com/repos/${repo}/environments/release`, {
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${jeton}`,
        'x-github-api-version': '2022-11-28',
        'user-agent': 'fivem-website-template-release',
      },
      redirect: 'error',
      signal: AbortSignal.timeout(20_000),
    })
  } catch (e) {
    throw new Refus(`lecture de l'environnement « release » impossible (${e.name}) : rien n'est publié.`)
  }
  const r = evaluerEnvironnement(reponse.status, await reponse.text())
  return `OK : l'environnement « release » exige une approbation (${r.approbateurs} approbateur(s) désigné(s)).`
})
