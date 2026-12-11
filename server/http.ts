// Outils HTTP communs : erreurs typées, contrôle d'origine, autorisation par
// rôle, lecture validée du corps JSON.
import type { Context, MiddlewareHandler } from 'hono'
import { z, type ZodType } from 'zod'
import { aLeRole, type Role } from './roles.ts'

export interface UtilisateurSession {
  id: string
  name: string
  image: string | null
  role: Role
  discordId: string | null
}

export type AppEnv = {
  Variables: {
    /** Adresse publique du site pour cette requête (cf. site-url.ts). */
    siteUrl: string
    /** Adresse IP du client (en-têtes du proxy seulement si TRUST_PROXY=1), normalisée : préfixe /64 en IPv6. */
    clientIp: string
    /** Utilisateur connecté (résolu à la demande, une fois par requête). */
    session: () => Promise<UtilisateurSession | null>
  }
}

export class HttpError extends Error {
  constructor(
    public readonly status: 400 | 401 | 403 | 404 | 409 | 413 | 415 | 422 | 429 | 500 | 503,
    message: string,
    public readonly code: string,
    public readonly details?: unknown,
  ) {
    super(message)
    this.name = 'HttpError'
  }
}

export const nonTrouve = (message = 'Introuvable') => new HttpError(404, message, 'not_found')

const METHODES_LECTURE = new Set(['GET', 'HEAD', 'OPTIONS'])

/**
 * Anti-CSRF : une requête d'écriture doit venir de l'origine du site
 * (en-tête Origin obligatoire, et Sec-Fetch-Site « same-origin » s'il est
 * présent). Les cookies de session sont par ailleurs en SameSite=Lax.
 */
export const memeOrigine: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!METHODES_LECTURE.has(c.req.method)) {
    const attendue = new URL(c.var.siteUrl).origin
    const origine = c.req.header('origin')
    if (!origine || origine !== attendue) {
      throw new HttpError(403, 'Origine de la requête refusée', 'bad_origin')
    }
    const site = c.req.header('sec-fetch-site')
    if (site && site !== 'same-origin') {
      throw new HttpError(403, 'Origine de la requête refusée', 'bad_origin')
    }
  }
  await next()
}

/** Exige une session et au moins le rôle `minimum` : 401 sans session, 403 sinon. */
export function exigerRole(minimum: Role): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const utilisateur = await c.var.session()
    if (!utilisateur) throw new HttpError(401, 'Connexion requise', 'unauthorized')
    if (!aLeRole(utilisateur.role, minimum)) throw new HttpError(403, 'Droits insuffisants', 'forbidden')
    await next()
  }
}

/** Utilisateur de la requête, garanti par `exigerRole` placé avant. */
export async function utilisateur(c: Context<AppEnv>): Promise<UtilisateurSession> {
  const u = await c.var.session()
  if (!u) throw new HttpError(401, 'Connexion requise', 'unauthorized')
  return u
}

/** Lit un corps JSON (Content-Type application/json exigé) et le valide. */
export async function lireCorps<T>(c: Context, schema: ZodType<T>): Promise<T> {
  const type = c.req.header('content-type') ?? ''
  if (!/^application\/json\b/i.test(type)) {
    throw new HttpError(415, 'Corps JSON attendu (Content-Type: application/json)', 'unsupported_media_type')
  }
  let json: unknown
  try {
    json = await c.req.json()
  } catch {
    throw new HttpError(400, 'JSON invalide', 'invalid_json')
  }
  return validerOuEchouer(schema, json)
}

/** Valide des paramètres ; lève une erreur 422 détaillée sinon. */
export function validerOuEchouer<T>(schema: ZodType<T>, valeur: unknown): T {
  const parsed = schema.safeParse(valeur)
  if (!parsed.success) {
    throw new HttpError(422, 'Données invalides', 'validation_failed', z.treeifyError(parsed.error))
  }
  return parsed.data
}
