// Au démarrage : sauvegarde horodatée de la base (5 dernières gardées), puis
// application des migrations Prisma en attente (`prisma migrate deploy`).
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import Database from 'better-sqlite3'
import { log } from './log.ts'

export const SAUVEGARDES_GARDEES = 5

/** Chemin du fichier SQLite à partir d'une adresse « file:… ». */
export function cheminBase(url: string): string {
  return url.replace(/^file:/, '')
}

/**
 * Copie cohérente de la base (API de sauvegarde de SQLite : tient compte du
 * journal WAL) dans `dossier`, puis ne garde que les `garder` plus récentes.
 * Renvoie le chemin de la copie, ou null s'il n'y a rien à sauvegarder.
 */
export async function sauvegarderBase(
  fichierBase: string,
  dossier: string,
  garder = SAUVEGARDES_GARDEES,
  maintenant = new Date(),
): Promise<string | null> {
  if (!fs.existsSync(fichierBase) || fs.statSync(fichierBase).size === 0) return null
  fs.mkdirSync(dossier, { recursive: true, mode: 0o700 })
  const horodatage = maintenant.toISOString().replace(/[:.]/g, '-')
  const nom = path.basename(fichierBase, path.extname(fichierBase))
  const cible = path.join(dossier, `${nom}-${horodatage}.db`)
  const source = new Database(fichierBase, { readonly: true, fileMustExist: true })
  try {
    await source.backup(cible)
  } finally {
    source.close()
  }
  fs.chmodSync(cible, 0o600)

  const motif = new RegExp(`^${nom.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-.+\\.db$`)
  const anciennes = fs
    .readdirSync(dossier)
    .filter((f) => motif.test(f))
    .sort()
    .reverse()
    .slice(garder)
  for (const f of anciennes) fs.rmSync(path.join(dossier, f), { force: true })
  return cible
}

/** Applique les migrations en attente avec le CLI Prisma (dépendance de production). */
export function appliquerMigrations(appRoot: string, databaseUrl: string): void {
  const require = createRequire(import.meta.url)
  const cli = require.resolve('prisma/build/index.js')
  try {
    const sortie = execFileSync(process.execPath, [cli, 'migrate', 'deploy'], {
      cwd: appRoot,
      env: { ...process.env, DATABASE_URL: databaseUrl, PRISMA_HIDE_UPDATE_MESSAGE: '1' },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    const resume = sortie.trim().split('\n').pop()
    if (resume) log.info(`Migrations : ${resume}`)
  } catch (err) {
    const e = err as { stdout?: string; stderr?: string }
    throw new Error(`Échec des migrations de la base :\n${e.stdout ?? ''}${e.stderr ?? ''}`)
  }
}
