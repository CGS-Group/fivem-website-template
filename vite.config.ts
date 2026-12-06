import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import { fileURLToPath } from 'url'
import imagesResponsives from './vite/images-responsives.ts'
import precompression from './vite/precompression.ts'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const CACHE_IMAGES = path.resolve(__dirname, 'node_modules/.cache/images-responsives')

// Deux builds : le client (dist/client) puis, avec --ssr, le serveur
// (dist/server) qui regroupe le serveur Hono (server/index.ts) et l'entrée du
// rendu serveur (src/entry-server.tsx). Les dépendances restent dans
// node_modules (non embarquées).
export default defineConfig(({ isSsrBuild }) => ({
  plugins: [
    react(),
    // Variantes AVIF/WebP des images de src/assets (cf. vite/images-responsives.ts).
    imagesResponsives({ dossier: path.resolve(__dirname, 'src/assets'), cache: CACHE_IMAGES }),
    // Fichiers texte du build client compressés à l'avance (.br, .gz).
    precompression(),
  ],
  resolve: {
    alias: {
      '@assets': path.resolve(__dirname, 'src/assets'),
    },
  },
  build: isSsrBuild
    ? {
        // Mêmes URL d'assets que le client (jamais en ligne : srcset complet).
        assetsInlineLimit: (fichier: string) => (fichier.startsWith(CACHE_IMAGES) ? false : undefined),
        outDir: 'dist/server',
        target: 'node24',
        rolldownOptions: {
          input: {
            index: path.resolve(__dirname, 'server/index.ts'),
            'entry-server': path.resolve(__dirname, 'src/entry-server.tsx'),
          },
          output: { format: 'esm', entryFileNames: '[name].js' },
        },
      }
    : {
        outDir: 'dist/client',
        // Variantes d'images jamais intégrées en base64 dans le JS.
        assetsInlineLimit: (fichier: string) => (fichier.startsWith(CACHE_IMAGES) ? false : undefined),
        // Manifeste : le serveur y trouve la feuille de style de l'administration.
        manifest: true,
        rolldownOptions: {
          output: {
            // Chunk séparé pour React/router (change rarement : meilleur cache
            // navigateur). Vite 8 (Rolldown) : `codeSplitting.groups` remplace
            // l'ancien `manualChunks` objet. Pas de groupe pour motion : le site
            // n'en charge que `m` + `domAnimation` (LazyMotion), l'administration
            // ajoute `domMax` dans son propre chunk.
            codeSplitting: {
              groups: [
                { name: 'react', test: /[\\/]node_modules[\\/](react|react-dom|scheduler|react-router|cookie-es|@remix-run[\\/]route-pattern)[\\/]/ },
              ],
            },
          },
        },
      },
}))
