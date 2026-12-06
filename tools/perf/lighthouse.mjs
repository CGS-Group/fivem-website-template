// Mesure Lighthouse (profil mobile par défaut de Lighthouse : Moto G Power,
// réseau 4G lent simulé, processeur ralenti ×4) des pages publiques.
//   node lighthouse.mjs [--url <serveur>] [--pages /,/reglement,/cgu] [--out output/<nom>]
// Sans --url, le serveur de l'application est démarré depuis le build
// (npm run build d'abord), avec une base neuve et aucune variable (cf.
// tools/visual/lib.mjs). Chromium : celui installé par Playwright pour
// tools/visual (npx playwright install chromium dans tools/visual).
// Écrit un rapport HTML et JSON par page, puis un résumé (scores et poids
// transférés par type de ressource) dans <out>/resume.json.
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import lighthouse from 'lighthouse'
import * as chromeLauncher from 'chrome-launcher'
import { parseArgs, startAppServer } from '../visual/lib.mjs'

const DIR = path.dirname(fileURLToPath(import.meta.url))
const args = parseArgs(process.argv.slice(2))
const pages = String(args.pages ?? '/,/reglement,/cgu').split(',')
const outDir = path.resolve(DIR, args.out ?? 'output/derniere')

// Playwright est une dépendance de tools/visual : on le résout depuis là-bas.
const requireVisual = createRequire(path.join(DIR, '..', 'visual', 'package.json'))
const { chromium } = requireVisual('playwright')

const server = args.url ? null : await startAppServer()
const base = args.url ?? server.url
const chrome = await chromeLauncher.launch({
  chromePath: chromium.executablePath(),
  chromeFlags: ['--headless=new', '--no-first-run', '--disable-extensions'],
})
const ko = (o) => Math.round((o ?? 0) / 102.4) / 10
const resume = []
try {
  fs.mkdirSync(outDir, { recursive: true })
  for (const p of pages) {
    const url = new URL(p, base).toString()
    const { lhr, report } = await lighthouse(
      url,
      { port: chrome.port, output: ['html', 'json'], logLevel: 'error' },
      undefined,
    )
    const nom = p === '/' ? 'accueil' : p.replace(/^\//, '').replace(/\//g, '-')
    fs.writeFileSync(path.join(outDir, `${nom}.html`), report[0])
    fs.writeFileSync(path.join(outDir, `${nom}.json`), report[1])
    const scores = Object.fromEntries(
      Object.entries(lhr.categories).map(([k, c]) => [k, Math.round((c.score ?? 0) * 100)]),
    )
    const poids = Object.fromEntries(
      (lhr.audits['resource-summary']?.details?.items ?? []).map((i) => [i.resourceType, { requetes: i.requestCount, ko: ko(i.transferSize) }]),
    )
    const metriques = Object.fromEntries(
      ['first-contentful-paint', 'largest-contentful-paint', 'total-blocking-time', 'cumulative-layout-shift', 'speed-index'].map(
        (id) => [id, lhr.audits[id]?.displayValue],
      ),
    )
    const echecs = Object.values(lhr.audits)
      .filter((a) => a.score !== null && a.score < 0.9 && a.scoreDisplayMode !== 'informative' && a.scoreDisplayMode !== 'notApplicable')
      .map((a) => `${a.id}${a.displayValue ? ` (${a.displayValue})` : ''}`)
    resume.push({ page: p, scores, metriques, poids, echecs })
    console.log(`\n${p}`)
    console.log(`  scores    ${Object.entries(scores).map(([k, v]) => `${k} ${v}`).join(' · ')}`)
    console.log(`  mesures   ${Object.entries(metriques).map(([k, v]) => `${k} ${v}`).join(' · ')}`)
    console.log(`  transfert ${Object.entries(poids).map(([k, v]) => `${k} ${v.ko} Ko (${v.requetes})`).join(' · ')}`)
    if (echecs.length) console.log(`  à revoir  ${echecs.join(', ')}`)
  }
  fs.writeFileSync(path.join(outDir, 'resume.json'), JSON.stringify(resume, null, 2) + '\n')
  console.log(`\nRapports : ${path.relative(process.cwd(), outDir)}`)
} finally {
  await chrome.kill()
  await server?.close()
}
