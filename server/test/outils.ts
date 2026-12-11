// Outils communs aux tests du serveur : base SQLite temporaire avec la
// migration initiale, application Hono avec une session simulée.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import Database from 'better-sqlite3'
import { ouvrirBase, type Db } from '../db.ts'
import { loadEnv, type Env } from '../env.ts'
import { creerApp } from '../app.ts'
import type { GestionnaireAuth } from '../auth.ts'
import type { Secrets } from '../secrets.ts'
import type { SourcesRendu } from '../ssr.ts'
import { normaliserRole } from '../roles.ts'

const RACINE = path.resolve(import.meta.dirname, '..', '..')

/** Identifiant Discord de test (18 chiffres), construit pour ne jamais ressembler à un vrai. */
export function idDiscord(n: number): string {
  return `9${String(n).padStart(17, '0')}`
}

export async function creerBaseTest(): Promise<{ db: Db; dossier: string; fermer: () => Promise<void> }> {
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'fwt-test-'))
  const fichier = path.join(dossier, 'app.db')
  const sql = fs
    .readdirSync(path.join(RACINE, 'prisma', 'migrations'))
    .filter((d) => /^\d+_/.test(d))
    .sort()
    .map((d) => fs.readFileSync(path.join(RACINE, 'prisma', 'migrations', d, 'migration.sql'), 'utf8'))
    .join('\n')
  const brut = new Database(fichier)
  brut.exec(sql)
  brut.close()
  const db = await ouvrirBase(`file:${fichier}`)
  return {
    db,
    dossier,
    fermer: async () => {
      await db.$disconnect()
      fs.rmSync(dossier, { recursive: true, force: true })
    },
  }
}

export function envTest(vars: Record<string, string> = {}): Env {
  return loadEnv({ DATA_DIR: os.tmpdir(), ...vars })
}

export const SECRETS_TEST: Secrets = {
  authSecret: 'secret-de-test-'.padEnd(48, 'x'),
  authSecretSource: 'env',
  authSecretGenere: false,
  setupCode: 'ABCD-EFGH',
  fichier: '/dev/null',
}

export function sourcesTest(compteur = { n: 0 }): SourcesRendu {
  return {
    gabarit: async () =>
      '<!doctype html><html><head><meta name="viewport" content="width=device-width" /><title>Gabarit</title></head><body><div id="root"></div></body></html>',
    rendu: async () => async (url) => {
      compteur.n++
      return { html: `<title>Page ${url}</title><main>${url}</main>`, status: url === '/404' ? 404 : 200 }
    },
  }
}

/** Gestionnaire d'authentification simulé : la session est l'ID utilisateur de l'en-tête x-test-user. */
export function authSimulee(db: Db): GestionnaireAuth {
  return {
    identifiants: async () => null,
    etatSecretDiscord: async () => 'absent',
    invalider: () => {},
    instance: async () => {
      throw new Error('better-auth non utilisé dans ce test')
    },
    session: async (_siteUrl: string, entetes: Headers) => {
      const id = entetes.get('x-test-user')
      if (!id) return null
      const u = await db.user.findUnique({ where: { id } })
      return u ? { id: u.id, name: u.name, image: u.image, role: normaliserRole(u.role), discordId: u.discordId } : null
    },
  } as unknown as GestionnaireAuth
}

export function appTest(db: Db, env: Env = envTest(), sources: SourcesRendu = sourcesTest()) {
  return creerApp({ db, env, secrets: SECRETS_TEST, auth: authSimulee(db), sources, dossierStatique: null, dev: false })
}

export async function creerUtilisateur(db: Db, n: number, role = 'USER') {
  const discordId = idDiscord(n)
  return db.user.create({
    data: { id: `u${n}`, name: `Membre ${n}`, email: `${discordId}@discord.invalid`, role, discordId },
  })
}

export const ORIGINE = 'http://localhost'

/** En-têtes d'une requête d'écriture légitime (même origine). */
export function entetes(userId?: string, extra: Record<string, string> = {}): Record<string, string> {
  return {
    origin: ORIGINE,
    'content-type': 'application/json',
    ...(userId ? { 'x-test-user': userId } : {}),
    ...extra,
  }
}
