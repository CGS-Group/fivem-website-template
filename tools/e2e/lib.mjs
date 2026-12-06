// Démarrage du serveur de l'application pour le parcours de bout en bout :
// build de production, dossier de données temporaire, aucune variable
// d'environnement hormis celles passées explicitement.
import fs from 'node:fs'
import os from 'node:os'
import net from 'node:net'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export const TOOL_DIR = path.dirname(fileURLToPath(import.meta.url))
export const REPO_ROOT = path.resolve(TOOL_DIR, '..', '..')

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
 * premier lancement : dossier de données neuf (DATA_DIR temporaire, supprimé à
 * la fermeture), aucune variable hormis le port. Exige `npm run build` au
 * préalable. `env` : variables en plus (NODE_ENV=test pour la connexion
 * simulée).
 */
export async function startAppServer({ root = REPO_ROOT, log = console.log, env = {} } = {}) {
  const entree = path.join(root, 'dist', 'server', 'index.js')
  if (!fs.existsSync(entree)) {
    throw new Error(`Aucun build trouvé (${path.relative(root, entree)} manquant). Lance d'abord « npm run build ».`)
  }
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fwt-e2e-'))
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
