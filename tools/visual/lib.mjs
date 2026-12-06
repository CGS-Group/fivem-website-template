// Outillage de régression visuelle du site : démarrage du serveur de
// l'application (build de production, base temporaire, aucune variable
// d'environnement), capture déterministe des pages (Playwright, chromium seul).
import fs from 'node:fs'
import os from 'node:os'
import net from 'node:net'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

export const TOOL_DIR = path.dirname(fileURLToPath(import.meta.url))
export const REPO_ROOT = path.resolve(TOOL_DIR, '..', '..')

// Routes publiques du site + une URL inexistante pour la 404.
export const ROUTES = [
  { name: 'accueil', path: '/' },
  { name: 'reglement', path: '/reglement' },
  { name: 'cgu', path: '/cgu' },
  { name: 'mentions-legales', path: '/mentions-legales' },
  { name: 'confidentialite', path: '/confidentialite' },
  { name: '404', path: '/page-inexistante-404' },
]

export const VIEWPORTS = [
  { name: 'bureau', viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false },
  { name: 'mobile', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
]

// Instant fictif fixe : toutes les minuteries (carrousel, animations JS) avancent
// uniquement quand le script le décide, donc toujours de la même quantité.
const FAKE_START = new Date('2026-01-01T12:00:00Z')

function portLibre() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer()
    srv.once('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address()
      srv.close(() => resolve(port))
    })
  })
}

/**
 * Démarre le serveur de production (node dist/server/index.js) comme au
 * premier lancement : dossier de données neuf, aucune variable hormis le port.
 * Exige `npm run build` au préalable. `env` : variables en plus (parcours de
 * l'administration : NODE_ENV=test pour la connexion simulée).
 */
export async function startAppServer({ root = REPO_ROOT, log = console.log, env = {} } = {}) {
  const entree = path.join(root, 'dist', 'server', 'index.js')
  if (!fs.existsSync(entree)) {
    throw new Error(`Aucun build trouvé (${path.relative(root, entree)} manquant). Lance d'abord « npm run build ».`)
  }
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fwt-visual-'))
  const port = await portLibre()
  const enfant = spawn(process.execPath, [entree], {
    cwd: root,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, DATA_DIR: dataDir, PORT: String(port), HOST: '127.0.0.1', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let sortie = ''
  enfant.stdout.on('data', (d) => (sortie += d))
  enfant.stderr.on('data', (d) => (sortie += d))
  const url = `http://127.0.0.1:${port}`
  const close = async () => {
    if (enfant.exitCode === null) {
      const fin = new Promise((r) => enfant.once('exit', r))
      enfant.kill('SIGTERM')
      await fin
    }
    fs.rmSync(dataDir, { recursive: true, force: true })
  }
  for (let i = 0; i < 100; i++) {
    if (enfant.exitCode !== null) break
    try {
      const res = await fetch(`${url}/api/health`)
      if (res.ok) {
        log(`Serveur de l'application démarré (${url}, données dans ${dataDir})`)
        return { url, close }
      }
    } catch {
      /* pas encore prêt */
    }
    await new Promise((r) => setTimeout(r, 200))
  }
  await close()
  throw new Error(`Le serveur n'a pas démarré :\n${sortie}`)
}

const dbg = (m) => process.env.VISUAL_DEBUG && console.log(`    [debug] ${m}`)

// Le carrousel de l'accueil change de diapositive toutes les 6 s de temps fictif :
// tout le temps fictif écoulé avant la capture doit rester sous ce seuil, sinon
// la capture tombe au milieu d'une transition.
const STEP_MS = 16
const SETTLE_MS = 3500
const FINAL_MS = 200
const FAKE_BUDGET_MS = 5500

async function settlePage(page, viewportHeight) {
  // Fait défiler toute la page pour déclencher les animations « à l'apparition »
  // et le chargement paresseux des images, puis revient en haut.
  const total = await page.evaluate(() => document.documentElement.scrollHeight)
  dbg(`hauteur ${total}`)
  const step = Math.floor(viewportHeight / 2)
  const steps = Math.ceil(total / step) + 1
  const budget = steps * STEP_MS + SETTLE_MS + FINAL_MS
  if (budget > FAKE_BUDGET_MS) {
    throw new Error(`Page trop haute (${total} px) : ${budget} ms de temps fictif > ${FAKE_BUDGET_MS} ms`)
  }
  for (let y = 0; y < total; y += step) {
    await page.evaluate((top) => window.scrollTo(0, top), y)
    await page.waitForTimeout(60)
    await page.clock.runFor(STEP_MS)
  }
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await page.waitForTimeout(60)
  await page.clock.runFor(STEP_MS)
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.waitForTimeout(100)
  dbg('défilement fini')
  await page.clock.runFor(SETTLE_MS)
  dbg('animations finies')
  await page.waitForLoadState('networkidle')
  dbg('réseau calme')
  // Attente côté Node : dans la page, setTimeout est simulé par l'horloge.
  // Les images paresseuses jamais approchées (diapositives masquées du carrousel)
  // ne se chargent pas, comme dans un vrai navigateur : on ne les attend pas.
  for (let i = 0; i < 50; i++) {
    const pending = await page.evaluate(() =>
      Array.from(document.images).filter((img) => !img.complete && img.loading !== 'lazy').length,
    )
    if (pending === 0) break
    await page.waitForTimeout(100)
  }
  dbg(
    'images non chargées : ' +
      (await page.evaluate(() =>
        Array.from(document.images)
          .filter((img) => !img.complete)
          .map((img) => `${img.getAttribute('src')} (${img.loading}, visible=${img.checkVisibility()})`)
          .join(', '),
      )),
  )
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all(
      Array.from(document.images)
        .filter((img) => img.complete)
        .map((img) => img.decode().catch(() => {})),
    )
  })
  dbg('images et polices prêtes')
  await page.clock.runFor(FINAL_MS)
  await page.waitForTimeout(200)
}

/**
 * Capture toutes les routes dans tous les formats.
 * @returns {Promise<string[]>} chemins des PNG écrits
 */
export async function captureAll({ baseUrl, outDir, routes = ROUTES, log = console.log }) {
  fs.mkdirSync(outDir, { recursive: true })
  const written = []
  // Rendu logiciel et profil couleur fixe : supprime le bruit de rastérisation.
  const browser = await chromium.launch({
    args: [
      '--disable-gpu',
      '--disable-partial-raster',
      '--disable-skia-runtime-opts',
      '--force-color-profile=srgb',
      '--disable-lcd-text',
      '--font-render-hinting=none',
      '--hide-scrollbars',
    ],
  })
  try {
    for (const vp of VIEWPORTS) {
      const context = await browser.newContext({
        viewport: vp.viewport,
        isMobile: vp.isMobile,
        hasTouch: vp.hasTouch,
        deviceScaleFactor: 1,
        locale: 'fr-FR',
        timezoneId: 'Europe/Paris',
        colorScheme: 'dark',
        reducedMotion: 'reduce',
        serviceWorkers: 'block',
      })
      const base = new URL(baseUrl)
      await context.route('**/*', async (route) => {
        const url = new URL(route.request().url())
        // API du site (règlement…) : bloquée comme lors de la référence, prise
        // sans source de données. Les captures jugent le rendu du site, pas le
        // contenu de la base.
        if (url.host === base.host) {
          return url.pathname.startsWith('/api/') ? route.abort('blockedbyclient') : route.continue()
        }
        if (url.protocol === 'data:' || url.protocol === 'blob:') return route.continue()
        // Polices auto-hébergées : servies par le site lui-même. Tout appel
        // extérieur (Discord, ancien Google Fonts…) est bloqué de façon déterministe.
        return route.abort('blockedbyclient')
      })
      for (const r of routes) {
        const page = await context.newPage()
        await page.clock.install({ time: FAKE_START })
        await page.clock.pauseAt(new Date(FAKE_START.getTime() + 1000))
        await page.goto(new URL(r.path, baseUrl).toString(), { waitUntil: 'load' })
        await page.waitForLoadState('networkidle')
        await settlePage(page, vp.viewport.height)
        const file = path.join(outDir, `${vp.name}--${r.name}.png`)
        // Zones des images affichées (coordonnées de la page entière) : le juge
        // y tolère le bruit de rééchantillonnage des variantes responsives.
        // Les animations infinies (défilement de la galerie) sont d'abord
        // annulées, comme le fait `animations: 'disabled'` : zones et capture
        // voient la même position.
        await page.evaluate(() => {
          for (const a of document.getAnimations()) if (a.effect?.getTiming().iterations === Infinity) a.cancel()
        })
        // Une image paresseuse ramenée dans la page par l'annulation se charge.
        for (let i = 0; i < 50; i++) {
          const enAttente = await page.evaluate(
            () =>
              Array.from(document.images).filter((img) => {
                const r = img.getBoundingClientRect()
                return !img.complete && img.checkVisibility() && r.right > 0 && r.left < window.innerWidth
              }).length,
          )
          if (enAttente === 0) break
          await page.waitForTimeout(100)
        }
        const zones = await page.evaluate(() =>
          Array.from(document.images)
            .filter((img) => img.checkVisibility())
            .map((img) => {
              const r = img.getBoundingClientRect()
              return { x: r.left + window.scrollX, y: r.top + window.scrollY, w: r.width, h: r.height }
            })
            .filter((z) => z.w > 0 && z.h > 0),
        )
        fs.writeFileSync(file.replace(/\.png$/, '.images.json'), JSON.stringify(zones) + '\n')
        await page.screenshot({ path: file, fullPage: true, animations: 'disabled', caret: 'hide', scale: 'css', timeout: 20000 })
        written.push(file)
        log(`  ${path.basename(file)}`)
        await page.close()
      }
      await context.close()
    }
  } finally {
    await browser.close()
  }
  return written
}

export function parseArgs(argv) {
  const args = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (!a.startsWith('--')) continue
    const key = a.slice(2)
    const next = argv[i + 1]
    if (next && !next.startsWith('--')) {
      args[key] = next
      i++
    } else {
      args[key] = true
    }
  }
  return args
}
