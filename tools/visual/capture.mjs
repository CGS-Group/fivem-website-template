// Capture les pages du site.
//   node capture.mjs --out baseline            (référence, à ne refaire que sur décision)
//   node capture.mjs --out output/current      (capture de travail)
// Options : --url <URL d'un serveur déjà lancé> (sinon le serveur de
//           l'application est démarré depuis le build : npm run build d'abord)
import path from 'node:path'
import fs from 'node:fs'
import { TOOL_DIR, captureAll, parseArgs, startAppServer } from './lib.mjs'

const args = parseArgs(process.argv.slice(2))
const outDir = path.resolve(TOOL_DIR, args.out ?? 'output/current')

const server = args.url ? null : await startAppServer()
const baseUrl = args.url ?? server.url
try {
  fs.rmSync(outDir, { recursive: true, force: true })
  console.log(`Capture de ${baseUrl} → ${path.relative(TOOL_DIR, outDir)}`)
  const files = await captureAll({ baseUrl, outDir })
  console.log(`${files.length} captures écrites.`)
} finally {
  await server?.close()
}
