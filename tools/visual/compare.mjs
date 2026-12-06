// Juge visuel : recapture le site et compare chaque page à la référence
// (tools/visual/baseline/). Code de sortie 0 si tout est identique, 1 sinon.
//   node compare.mjs [--url <serveur>] [--threshold 0.1] [--image-threshold 0.4] [--max-ratio 0]
// Sans --url, le serveur de l'application est démarré depuis le build
// (npm run build d'abord), avec une base neuve et aucune variable.
// Les captures courantes vont dans output/current, les images de différence
// dans output/diff (rouge = pixels différents).
import fs from 'node:fs'
import path from 'node:path'
import { PNG } from 'pngjs'
import pixelmatch from 'pixelmatch'
import { TOOL_DIR, captureAll, parseArgs, startAppServer } from './lib.mjs'

const args = parseArgs(process.argv.slice(2))
const baselineDir = path.join(TOOL_DIR, 'baseline')
const currentDir = path.resolve(TOOL_DIR, args.current ?? 'output/current')
const diffDir = path.join(TOOL_DIR, 'output', 'diff')
// Seuil de couleur par pixel (0 = strict, 1 = laxiste) : bas pour ne tolérer que
// l'anticrénelage. max-ratio = part de pixels différents tolérée par page.
const threshold = Number(args.threshold ?? 0.1)
// Seuil à l'intérieur des images affichées (zones relevées à la capture) : les
// variantes AVIF/WebP en plusieurs largeurs (lot L6) sont rééchantillonnées et
// ré-encodées, d'où un léger bruit de couleur sur les détails fins. Le seuil
// reste assez bas pour signaler une autre image, un recadrage ou un décalage ;
// hors des images (texte, mise en page, couleurs), le seuil strict s'applique.
const imageThreshold = Number(args['image-threshold'] ?? 0.4)
const MARGE_ZONE = 2
const maxRatio = Number(args['max-ratio'] ?? 0)

if (!fs.existsSync(baselineDir)) {
  console.error('Référence absente : tools/visual/baseline/ est vide.')
  process.exit(2)
}

if (!args['no-capture']) {
  const server = args.url ? null : await startAppServer()
  try {
    fs.rmSync(currentDir, { recursive: true, force: true })
    console.log(`Capture de ${args.url ?? server.url}…`)
    await captureAll({ baseUrl: args.url ?? server.url, outDir: currentDir })
  } finally {
    await server?.close()
  }
}

fs.rmSync(diffDir, { recursive: true, force: true })
fs.mkdirSync(diffDir, { recursive: true })

/** Masque des pixels situés dans une image affichée (avec une marge pour l'anticrénelage du bord). */
function masqueImages(largeur, hauteur, zones) {
  const masque = new Uint8Array(largeur * hauteur)
  for (const z of zones) {
    const x0 = Math.max(0, Math.floor(z.x) - MARGE_ZONE)
    const y0 = Math.max(0, Math.floor(z.y) - MARGE_ZONE)
    const x1 = Math.min(largeur, Math.ceil(z.x + z.w) + MARGE_ZONE)
    const y1 = Math.min(hauteur, Math.ceil(z.y + z.h) + MARGE_ZONE)
    for (let y = y0; y < y1; y++) masque.fill(1, y * largeur + x0, y * largeur + x1)
  }
  return masque
}

/**
 * Nombre de pixels différents : seuil strict hors des images, seuil
 * `imageThreshold` dans les images. L'image de différence montre les pixels
 * retenus en rouge.
 */
function comparer(a, b, diff, zones) {
  const { width: l, height: h } = a
  const strict = new PNG({ width: l, height: h })
  pixelmatch(a.data, b.data, strict.data, l, h, { threshold, diffMask: true })
  const souple = new PNG({ width: l, height: h })
  if (zones.length) pixelmatch(a.data, b.data, souple.data, l, h, { threshold: imageThreshold, diffMask: true })
  const masque = masqueImages(l, h, zones)
  const estDiff = (png, i) => png.data[i * 4 + 3] > 0 && png.data[i * 4] === 255 && png.data[i * 4 + 1] === 0
  let count = 0
  for (let i = 0; i < l * h; i++) {
    const d = masque[i] ? estDiff(souple, i) : estDiff(strict, i)
    // Fond : capture courante atténuée ; différences en rouge.
    const g = 255 - Math.round((255 - (b.data[i * 4] + b.data[i * 4 + 1] + b.data[i * 4 + 2]) / 3) * 0.1)
    diff.data.set(d ? [255, 0, 0, 255] : [g, g, g, 255], i * 4)
    if (d) count++
  }
  return count
}

const baselines = fs.readdirSync(baselineDir).filter((f) => f.endsWith('.png')).sort()
const rows = []
for (const file of baselines) {
  const currentPath = path.join(currentDir, file)
  if (!fs.existsSync(currentPath)) {
    rows.push({ file, status: 'MANQUANTE', detail: 'capture courante absente' })
    continue
  }
  const a = PNG.sync.read(fs.readFileSync(path.join(baselineDir, file)))
  const b = PNG.sync.read(fs.readFileSync(currentPath))
  if (a.width !== b.width || a.height !== b.height) {
    rows.push({ file, status: 'DIFFÉRENTE', detail: `taille ${a.width}×${a.height} → ${b.width}×${b.height}` })
    continue
  }
  const diff = new PNG({ width: a.width, height: a.height })
  const zonesPath = currentPath.replace(/\.png$/, '.images.json')
  const zones = fs.existsSync(zonesPath) ? JSON.parse(fs.readFileSync(zonesPath, 'utf-8')) : []
  const count = comparer(a, b, diff, zones)
  const ratio = count / (a.width * a.height)
  if (count > 0) fs.writeFileSync(path.join(diffDir, file), PNG.sync.write(diff))
  rows.push({
    file,
    status: ratio <= maxRatio ? (count === 0 ? 'IDENTIQUE' : 'TOLÉRÉE') : 'DIFFÉRENTE',
    detail: count === 0 ? '' : `${count} px (${(ratio * 100).toFixed(4)} %)`,
  })
}
for (const extra of fs.readdirSync(currentDir).filter((f) => f.endsWith('.png') && !baselines.includes(f))) {
  rows.push({ file: extra, status: 'NOUVELLE', detail: 'absente de la référence' })
}

const width = Math.max(...rows.map((r) => r.file.length))
console.log('\nComparaison à la référence :')
for (const r of rows) console.log(`  ${r.file.padEnd(width)}  ${r.status.padEnd(10)}  ${r.detail}`)
const failed = rows.filter((r) => !['IDENTIQUE', 'TOLÉRÉE'].includes(r.status))
const ok = rows.length - failed.length
console.log(`\n${ok}/${rows.length} pages conformes (seuil ${threshold}, ${imageThreshold} dans les images, tolérance ${maxRatio * 100} %).`)
if (failed.length) {
  console.log(`Pages qui diffèrent : ${failed.map((r) => r.file).join(', ')}`)
  console.log(`Images de différence : ${path.relative(process.cwd(), diffDir)}`)
  process.exit(1)
}
