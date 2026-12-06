// Point d'entrée de production : `npm start` (node dist/server/index.js),
// après `npm run build`. Sert le build client (dist/client) et fait le rendu
// serveur avec dist/server/entry-server.js.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { demarrer } from './main.ts'
import type { RenduReact } from './ssr.ts'

const ici = path.dirname(fileURLToPath(import.meta.url))
const racine = path.resolve(ici, '..', '..')
const dossierClient = path.join(racine, 'dist', 'client')

const gabarit = fs.readFileSync(path.join(dossierClient, 'index.html'), 'utf8')
const { render, urlImage } = (await import(pathToFileURL(path.join(ici, 'entry-server.js')).href)) as {
  render: RenduReact
  urlImage: (valeur: string) => string
}

// Feuilles de style de l'administration (chunk chargé à la demande) : ajoutées
// aux pages /admin et /setup pour éviter un affichage sans style.
const manifeste = JSON.parse(fs.readFileSync(path.join(dossierClient, '.vite', 'manifest.json'), 'utf8')) as Record<
  string,
  { css?: string[] }
>
const cssAdmin = (manifeste['src/admin/AdminApp.tsx']?.css ?? []).map((f) => `/${f}`)

await demarrer({
  racine,
  dev: false,
  dossierStatique: dossierClient,
  sources: async () => ({
    sources: { gabarit: async () => gabarit, rendu: async () => render, urlImage: async () => urlImage, cssAdmin },
  }),
})
