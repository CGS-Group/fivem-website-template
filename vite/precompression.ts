// Plugin Vite : compression à l'avance (brotli 11 et gzip 9) des fichiers
// texte du build client, à côté de chaque fichier (.br, .gz). Le serveur les
// sert tels quels selon Accept-Encoding (serveStatic `precompressed`), sans
// compresser à chaque requête.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import type { Plugin } from 'vite'

const EXTENSIONS = /\.(js|mjs|css|svg|json|webmanifest|txt|xml|ico)$/i
const SEUIL_OCTETS = 1024

function fichiers(dossier: string): string[] {
  return fs.readdirSync(dossier, { withFileTypes: true }).flatMap((e) => {
    const chemin = path.join(dossier, e.name)
    return e.isDirectory() ? fichiers(chemin) : [chemin]
  })
}

export default function precompression(): Plugin {
  let sortie = ''
  return {
    name: 'precompression',
    apply: (_config, env) => env.command === 'build' && !env.isSsrBuild,
    configResolved(config) {
      sortie = path.resolve(config.root, config.build.outDir)
    },
    closeBundle() {
      for (const fichier of fichiers(sortie)) {
        if (!EXTENSIONS.test(fichier)) continue
        const brut = fs.readFileSync(fichier)
        if (brut.length < SEUIL_OCTETS) continue
        const br = zlib.brotliCompressSync(brut, {
          params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: brut.length },
        })
        const gz = zlib.gzipSync(brut, { level: 9 })
        if (br.length < brut.length) fs.writeFileSync(`${fichier}.br`, br)
        if (gz.length < brut.length) fs.writeFileSync(`${fichier}.gz`, gz)
      }
    },
  }
}
