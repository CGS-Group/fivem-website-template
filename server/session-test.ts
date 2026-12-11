// Session simulée pour les parcours de bout en bout (Playwright) : active
// SEULEMENT quand NODE_ENV=test, sur un serveur qui n'écoute que la boucle
// locale (HOST=127.0.0.1), sans TRUST_PROXY ni adresse HTTPS. Chaque requête
// doit en plus venir de la boucle locale sans passer par un proxy (aucun
// en-tête de transfert). Ailleurs, la route n'existe pas et le cookie est
// ignoré (cf. server/session-test.test.ts et server/securite.test.ts, S2) :
// un NODE_ENV=test posé par erreur en production n'ouvre donc rien.
//
//   GET /api/test/connexion?role=OWNER&retour=/admin
//     crée (ou reprend) le compte « test-owner » avec ce rôle, pose un cookie
//     de session et redirige vers `retour`.
import { randomBytes } from 'node:crypto'
import { Hono, type Context } from 'hono'
import { getCookie, setCookie } from 'hono/cookie'
import { getConnInfo } from '@hono/node-server/conninfo'
import type { Db } from './db.ts'
import type { Env } from './env.ts'
import type { AppEnv, UtilisateurSession } from './http.ts'
import { estRole, normaliserRole } from './roles.ts'
import { log } from './log.ts'
import { cheminInterneSur } from '../src/lib/liens.ts'

export const COOKIE_SESSION_TEST = 'fwt_test_session'

const HOTES_LOCAUX = new Set(['127.0.0.1', 'localhost', '::1'])
const ENTETES_PROXY = ['forwarded', 'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'x-real-ip', 'via']

/** Adresse de boucle locale (127.0.0.0/8, ::1, ou IPv4 dans IPv6). */
function estBoucleLocale(adresse: string | undefined): boolean {
  if (!adresse) return false
  const v4 = adresse.startsWith('::ffff:') ? adresse.slice(7) : adresse
  return v4 === '::1' || /^127(?:\.\d{1,3}){3}$/.test(v4)
}

/** Configuration où la connexion simulée peut exister (jamais un serveur exposé). */
function sessionTestPermise(env: Env): boolean {
  return (
    env.NODE_ENV === 'test' &&
    HOTES_LOCAUX.has(env.HOST) &&
    !env.TRUST_PROXY &&
    !env.SITE_URL?.startsWith('https://')
  )
}

/** La requête vient-elle directement de la machine (socket locale, sans proxy) ? */
function requeteLocale(c: Context<AppEnv>): boolean {
  if (ENTETES_PROXY.some((h) => c.req.header(h) !== undefined)) return false
  try {
    return estBoucleLocale(getConnInfo(c).remote.address)
  } catch {
    return false
  }
}

export function creerSessionTest(db: Db, env: Env) {
  if (!sessionTestPermise(env)) {
    if (env.NODE_ENV === 'test') {
      log.warn('NODE_ENV=test : connexion simulée NON ouverte (exige HOST=127.0.0.1, sans TRUST_PROXY ni SITE_URL en HTTPS).')
    }
    return null
  }
  log.warn('NODE_ENV=test : connexion simulée ouverte sur /api/test/connexion. Ne jamais utiliser en production.')
  const jetons = new Map<string, string>()

  const routes = new Hono<AppEnv>()
  routes.use('*', async (c, next) => {
    if (!requeteLocale(c)) return c.json({ error: 'Introuvable', code: 'not_found' }, 404)
    await next()
  })
  routes.get('/connexion', async (c) => {
    const role = c.req.query('role') ?? 'OWNER'
    if (!estRole(role)) return c.json({ error: 'Rôle inconnu', code: 'validation_failed' }, 422)
    const id = `test-${role.toLowerCase()}`
    await db.user.upsert({
      where: { id },
      create: { id, name: `Test ${role}`, email: `${id}@test.invalid`, role },
      update: { role },
    })
    const jeton = randomBytes(24).toString('hex')
    jetons.set(jeton, id)
    setCookie(c, COOKIE_SESSION_TEST, jeton, { httpOnly: true, sameSite: 'Lax', path: '/' })
    const retour = c.req.query('retour') ?? '/admin'
    return c.redirect(cheminInterneSur(retour) ? retour : '/admin')
  })

  return {
    routes,
    async session(c: Context<AppEnv>): Promise<UtilisateurSession | null> {
      if (!requeteLocale(c)) return null
      const jeton = getCookie(c, COOKIE_SESSION_TEST)
      const id = jeton ? jetons.get(jeton) : undefined
      if (!id) return null
      const u = await db.user.findUnique({ where: { id } })
      return u ? { id: u.id, name: u.name, image: u.image, role: normaliserRole(u.role), discordId: u.discordId } : null
    },
  }
}
