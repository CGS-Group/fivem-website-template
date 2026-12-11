// Variables d'environnement : toutes optionnelles. Validation zod avec des
// messages clairs ; une variable vide (« FOO= », fréquent avec docker compose)
// compte comme absente.
import path from 'node:path'
import { z } from 'zod'
import { MOTIF_CODE_FIVEM } from '../src/content/fivem.ts'

/** Identifiant Discord (snowflake) : 17 à 20 chiffres. */
const snowflake = z.string().regex(/^\d{17,20}$/, 'identifiant Discord attendu (17 à 20 chiffres)')

const booleen = z
  .string()
  .transform((v) => v.trim().toLowerCase())
  .pipe(z.enum(['1', '0', 'true', 'false', 'yes', 'no', 'oui', 'non']))
  .transform((v) => ['1', 'true', 'yes', 'oui'].includes(v))

const origine = z
  .string()
  .transform((v, ctx) => {
    let url: URL
    try {
      url = new URL(v.trim())
    } catch {
      ctx.addIssue({ code: 'custom', message: 'adresse invalide (ex. https://mon-serveur.fr)' })
      return z.NEVER
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      ctx.addIssue({ code: 'custom', message: 'doit commencer par http:// ou https://' })
      return z.NEVER
    }
    if (url.pathname !== '/' || url.search || url.hash) {
      ctx.addIssue({ code: 'custom', message: 'origine seule attendue, sans chemin (ex. https://mon-serveur.fr)' })
      return z.NEVER
    }
    return url.origin
  })

const listeIds = z
  .string()
  .transform((v) => v.split(/[\s,;]+/).filter(Boolean))
  .pipe(z.array(snowflake))

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']).optional(),
    PORT: z.coerce.number().int().min(0).max(65535).default(3000),
    HOST: z.string().min(1).default('0.0.0.0'),
    DATA_DIR: z.string().min(1).default('data'),
    DATABASE_URL: z
      .string()
      .refine((v) => v.startsWith('file:'), {
        message: 'seul SQLite est pris en charge pour l\'instant (adresse « file:… ») ; PostgreSQL viendra plus tard',
      })
      .optional(),
    SITE_URL: origine.optional(),
    TRUST_PROXY: booleen.default(false),
    AUTH_SECRET: z.string().min(32, 'au moins 32 caractères (laisser vide pour une génération automatique)').optional(),
    DISCORD_CLIENT_ID: snowflake.optional(),
    DISCORD_CLIENT_SECRET: z.string().min(8, 'secret trop court').max(256).optional(),
    ADMIN_DISCORD_IDS: listeIds.default([]),
    DISCORD_GUILD_ID: snowflake.optional(),
    DISCORD_ADMIN_ROLE_ID: snowflake.optional(),
    DISCORD_EDITOR_ROLE_ID: snowflake.optional(),
    UPLOAD_MAX_MB: z.coerce.number().min(1, 'au moins 1 Mo').max(50, '50 Mo au plus').default(8),
    FIVEM_SERVER_CODE: z
      .string()
      .trim()
      .toLowerCase()
      .regex(MOTIF_CODE_FIVEM, 'code cfx.re attendu (3 à 16 lettres ou chiffres, la fin de cfx.re/join/…)')
      .optional(),
  })

/** Règles croisées, vérifiées même si une autre variable est invalide. */
function reglesCroisees(env: Record<string, string | undefined>): string[] {
  const problemes: string[] = []
  if (Boolean(env.DISCORD_CLIENT_ID) !== Boolean(env.DISCORD_CLIENT_SECRET)) {
    problemes.push(
      `${env.DISCORD_CLIENT_ID ? 'DISCORD_CLIENT_SECRET' : 'DISCORD_CLIENT_ID'} : DISCORD_CLIENT_ID et DISCORD_CLIENT_SECRET vont ensemble (ou aucun des deux : assistant /setup)`,
    )
  }
  for (const cle of ['DISCORD_ADMIN_ROLE_ID', 'DISCORD_EDITOR_ROLE_ID']) {
    if (env[cle] && !env.DISCORD_GUILD_ID) {
      problemes.push(`${cle} : exige DISCORD_GUILD_ID (le serveur Discord où lire les rôles)`)
    }
  }
  return problemes
}

export type Env = z.infer<typeof schema> & {
  /** DATA_DIR résolu en chemin absolu. */
  dataDir: string
}

export class EnvError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Configuration invalide :\n${issues.map((i) => `  - ${i}`).join('\n')}`)
    this.name = 'EnvError'
  }
}

/** Lit et valide l'environnement. Lève EnvError avec un message par variable fautive. */
export function loadEnv(raw: NodeJS.ProcessEnv = process.env, cwd = process.cwd()): Env {
  const nonVides = Object.fromEntries(
    Object.entries(raw).filter(([, v]) => v !== undefined && v.trim() !== ''),
  )
  const parsed = schema.safeParse(nonVides)
  const problemes = [
    ...(parsed.success
      ? []
      : parsed.error.issues.map((issue) => `${issue.path.join('.') || 'environnement'} : ${issue.message}`)),
    ...reglesCroisees(nonVides),
  ]
  if (!parsed.success || problemes.length > 0) throw new EnvError(problemes)
  return { ...parsed.data, dataDir: path.resolve(cwd, parsed.data.DATA_DIR) }
}
