// Point d'entrée de développement : `npm run dev`. Un seul processus et un
// seul port : Vite (en intermédiaire, rechargement à chaud du site) puis le
// serveur Hono. tsx redémarre le serveur quand server/ change.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer as creerVite } from 'vite'
import { demarrer } from './main.ts'
import type { RenduReact } from './ssr.ts'

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

await demarrer({
  racine,
  dev: true,
  dossierStatique: null,
  sources: async (serveur) => {
    const vite = await creerVite({
      root: racine,
      appType: 'custom',
      server: { middlewareMode: true, hmr: { server: serveur } },
    })
    return {
      intermediaire: vite.middlewares,
      sources: {
        gabarit: async (url) => vite.transformIndexHtml(url, fs.readFileSync(path.join(racine, 'index.html'), 'utf8')),
        rendu: async () => ((await vite.ssrLoadModule('/src/entry-server.tsx')) as { render: RenduReact }).render,
        urlImage: async () =>
          ((await vite.ssrLoadModule('/src/entry-server.tsx')) as { urlImage: (v: string) => string }).urlImage,
      },
    }
  },
})
