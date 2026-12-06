#!/usr/bin/env node
// Test de garde : échoue si le dépôt contient des valeurs propres à
// l'exploitation d'origine (adresses figées, code serveur FiveM, ID Discord,
// anciens noms de projet, infos d'hébergement interne).
//
//   node tools/check-forbidden.mjs        (ou : npm run check:forbidden)
//
// Fichiers examinés : ceux suivis par git ou nouveaux non ignorés (les fichiers
// .env locaux, ignorés par git, ne sont donc jamais lus). Le contenu de
// démonstration (src/content/demo.ts), les avis NOTICE.md et la
// référence visuelle sont autorisés à citer ces valeurs.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const INTERDITS = [
  { nom: 'adresse brawlingblock.fr en dur', re: /brawlingblock\.fr/i },
  { nom: 'code serveur FiveM k5bd9d', re: /k5bd9d/i },
  { nom: 'ID Discord (17 à 19 chiffres)', re: /(?<![0-9])[0-9]{17,19}(?![0-9])/ },
  { nom: 'e-mail ou nom primevscripts', re: /primevscripts/i },
  { nom: 'hébergeur rapid-host', re: /rapid-host/i },
  { nom: 'ancien nom Section 9', re: /section ?9/i },
  { nom: 'ancien nom s9-hub', re: /s9-hub/i },
  { nom: 'ancien nom Elysium', re: /elysium/i },
  { nom: 'ancien nom bb-bot', re: /bb-bot/i },
]

// Chemins autorisés (relatifs à la racine, séparateur « / »).
const AUTORISES = [
  /^src\/content\/demo\.ts$/,
  /(^|\/)NOTICE\.md$/,
  /^tools\/visual\/baseline\//,
  /^tools\/check-forbidden\.mjs$/, // ce fichier contient les motifs eux-mêmes
]

// Jamais examinés : dépendances, builds, verrous de dépendances.
const EXCLUS = [
  /(^|\/)node_modules\//,
  /(^|\/)\.git\//,
  /(^|\/)(dist|dist-ssr|\.next)\//,
  /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock)$/,
]

function listerFichiers() {
  const sortie = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
    cwd: ROOT,
    encoding: 'utf-8',
    maxBuffer: 64 * 1024 * 1024,
  })
  return [...new Set(sortie.split('\0').filter(Boolean))]
}

function estBinaire(buf) {
  return buf.subarray(0, 8000).includes(0)
}

const constats = []
let examines = 0
for (const rel of listerFichiers()) {
  if (EXCLUS.some((re) => re.test(rel))) continue
  if (AUTORISES.some((re) => re.test(rel))) continue
  const abs = path.join(ROOT, rel)
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) continue // supprimé mais pas encore commité
  const buf = fs.readFileSync(abs)
  if (estBinaire(buf)) continue
  examines++
  const lignes = buf.toString('utf-8').split('\n')
  lignes.forEach((ligne, i) => {
    // Empreintes hexadécimales (SHA-1 d'une action épinglée, sha256 d'une
    // image) : retirées avant le contrôle, leurs suites de chiffres ne sont
    // pas des ID Discord.
    const sansEmpreintes = ligne.replace(/(?<![0-9a-f])(?:[0-9a-f]{64}|[0-9a-f]{40})(?![0-9a-f])/gi, '')
    for (const { nom, re } of INTERDITS) {
      if (re.test(sansEmpreintes)) constats.push(`${rel}:${i + 1}  ${nom}  │ ${ligne.trim().slice(0, 120)}`)
    }
  })
}

if (constats.length) {
  console.error(`✖ ${constats.length} valeur(s) interdite(s) trouvée(s) :\n`)
  for (const c of constats) console.error(`  ${c}`)
  console.error(
    '\nPlacez le contenu de démonstration dans src/content/demo.ts, ' +
      'et le reste en variable d\'environnement ou en réglage.',
  )
  process.exit(1)
}
console.log(`✓ Aucune valeur interdite (${examines} fichiers examinés).`)
