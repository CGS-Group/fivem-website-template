// Assistant d'installation /setup, ouvert tant qu'aucun propriétaire (OWNER)
// n'a été désigné ; ensuite /setup et /api/setup/* répondent 404, pour de bon
// (même si plus aucun compte n'a le rôle OWNER : le marqueur reste).
//
// Étapes : 1) code d'installation (affiché dans les journaux du serveur : prouve
// l'accès au serveur et empêche un inconnu de prendre la main sur un site
// fraîchement déployé) ; 2) ID et secret de l'appli Discord, si l'environnement
// ne les fournit pas ; 3) connexion Discord, puis le compte connecté devient
// propriétaire (une seule fois, protégé contre les requêtes concurrentes).
//
// Adresse du site : pendant l'installation, elle est déduite de la requête
// (celle que voit le navigateur) ; elle est enregistrée à la validation du
// code puis à la désignation du propriétaire, et sert ensuite à toutes les
// URL absolues (cf. adresse-site.ts). SITE_URL, si elle est définie, prime.
import { Hono, type Context } from 'hono'
import { getCookie, setCookie } from 'hono/cookie'
import { z } from 'zod'
import { estConflitUnicite, type Db } from './db.ts'
import type { Env } from './env.ts'
import type { Secrets } from './secrets.ts'
import { chiffrer, egaliteConstante, signer, verifierSignature } from './crypto.ts'
import { CLES, ecrireReglage, lireReglageTexte } from './settings.ts'
import { journaliser } from './audit.ts'
import { HttpError, lireCorps, nonTrouve, type AppEnv, type UtilisateurSession } from './http.ts'
import type { LimiteurDebit } from './rate-limit.ts'
import { USAGE_SECRET_DISCORD, type GestionnaireAuth } from './auth.ts'
import { estHttps } from './site-url.ts'
import type { AdresseSite } from './adresse-site.ts'
import type { SetupState } from '../src/admin/types.ts'

export const COOKIE_SETUP = 'fwt_setup'
const DUREE_COOKIE_S = 60 * 60

const CodeSchema = z.object({ code: z.string().max(32) })
const DiscordSchema = z.object({
  clientId: z.string().trim().regex(/^\d{17,20}$/, 'Client ID invalide : un nombre de 17 à 20 chiffres'),
  clientSecret: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{16,128}$/, 'Client Secret invalide : recopiez-le depuis l\'onglet OAuth2'),
})

export type ModeSetup = SetupState['mode']

export async function installationTerminee(db: Db): Promise<boolean> {
  if ((await db.user.count({ where: { role: 'OWNER' } })) > 0) return true
  return (await db.setting.count({ where: { key: CLES.setupOwner } })) > 0
}

export function modeSetup(env: Env): ModeSetup {
  if (env.ADMIN_DISCORD_IDS.length > 0) return 'liste-admins'
  if (env.DISCORD_GUILD_ID && env.DISCORD_ADMIN_ROLE_ID) return 'role-discord'
  return 'premier-connecte'
}

/** Le compte connecté peut-il devenir propriétaire ? */
export async function estEligible(db: Db, env: Env, user: UtilisateurSession): Promise<boolean> {
  switch (modeSetup(env)) {
    case 'liste-admins':
      return Boolean(user.discordId && env.ADMIN_DISCORD_IDS.includes(user.discordId))
    case 'role-discord':
      // Rôle ADMIN calculé à la connexion depuis les rôles du serveur Discord.
      return user.role === 'ADMIN'
    default:
      return (await db.user.count({ where: { role: { in: ['ADMIN', 'OWNER'] } } })) === 0
  }
}

function normaliserCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

export function creerSetup(deps: {
  db: Db
  env: Env
  secrets: Secrets
  auth: GestionnaireAuth
  limiteur: LimiteurDebit
  adresse: AdresseSite
}) {
  const { db, env, secrets, auth, limiteur, adresse } = deps

  /** Enregistre l'adresse vue pendant l'installation (sauf si SITE_URL est fixée). */
  async function memoriserAdresse(c: Context<AppEnv>): Promise<void> {
    if (!env.SITE_URL) await adresse.enregistrer(c.var.siteUrl)
  }
  // Clé du cookie liée au code : un nouveau code invalide les anciens cookies.
  const usageCookie = `setup-cookie:${secrets.setupCode}`

  function codeValide(c: Context<AppEnv>): boolean {
    const valeur = getCookie(c, COOKIE_SETUP)
    const signe = valeur ? verifierSignature(valeur, secrets.authSecret, usageCookie) : null
    const expire = Number(signe?.split(':')[1])
    return signe?.startsWith('ok:') === true && Number.isFinite(expire) && expire > Date.now()
  }

  async function exigerOuvert(): Promise<void> {
    if (await installationTerminee(db)) throw nonTrouve()
  }

  function exigerCode(c: Context<AppEnv>): void {
    if (!codeValide(c)) throw new HttpError(403, 'Saisissez d\'abord le code d\'installation', 'setup_code_required')
  }

  /** État de l'assistant pour la page /setup. */
  async function etat(c: Context<AppEnv>, erreur: string | null): Promise<SetupState> {
    const [identifiants, clientIdReglage, user] = await Promise.all([
      auth.identifiants(),
      lireReglageTexte(db, CLES.discordClientId),
      c.var.session(),
    ])
    const fromEnv = identifiants?.source === 'env'
    return {
      siteUrl: c.var.siteUrl,
      siteUrlFromEnv: Boolean(env.SITE_URL),
      callbackUrl: `${c.var.siteUrl}/api/auth/callback/discord`,
      discord: {
        configured: Boolean(identifiants),
        fromEnv,
        clientId: fromEnv ? null : (identifiants?.clientId ?? clientIdReglage),
      },
      codeVerified: codeValide(c),
      user: user ? { name: user.name, image: user.image } : null,
      mode: modeSetup(env),
      eligible: user ? await estEligible(db, env, user) : false,
      error: erreur,
    }
  }

  const api = new Hono<AppEnv>()

  api.use('*', async (_c, next) => {
    await exigerOuvert()
    await next()
  })

  api.post('/code', async (c) => {
    const attente = limiteur.consommer(`setup-code:${c.var.clientIp}`, 10, 15 * 60)
    if (attente) throw new HttpError(429, `Trop d'essais, réessayez dans ${Math.ceil(attente / 60)} min`, 'rate_limited')
    const { code } = await lireCorps(c, CodeSchema)
    if (!egaliteConstante(normaliserCode(code), normaliserCode(secrets.setupCode))) {
      throw new HttpError(403, 'Code d\'installation incorrect', 'bad_setup_code')
    }
    await memoriserAdresse(c)
    const expire = Date.now() + DUREE_COOKIE_S * 1000
    setCookie(c, COOKIE_SETUP, signer(`ok:${expire}`, secrets.authSecret, usageCookie), {
      httpOnly: true,
      secure: estHttps(c.var.siteUrl),
      sameSite: 'Lax',
      path: '/',
      maxAge: DUREE_COOKIE_S,
    })
    return c.json({ ok: true })
  })

  api.post('/discord', async (c) => {
    exigerCode(c)
    if (env.DISCORD_CLIENT_ID) {
      throw new HttpError(409, 'Les identifiants Discord sont fournis par les variables d\'environnement', 'discord_from_env')
    }
    const corps = await lireCorps(c, DiscordSchema)
    await ecrireReglage(db, CLES.discordClientId, corps.clientId)
    await ecrireReglage(db, CLES.discordClientSecret, chiffrer(corps.clientSecret, secrets.authSecret, USAGE_SECRET_DISCORD))
    auth.invalider()
    await journaliser(db, {
      action: 'UPDATED',
      entityType: 'SETTINGS',
      entityId: 'discord',
      entityName: 'Application Discord',
      actorLabel: 'setup',
      details: { clientId: corps.clientId },
    })
    return c.json({ ok: true })
  })

  api.post('/claim', async (c) => {
    exigerCode(c)
    const user = await c.var.session()
    if (!user) throw new HttpError(401, 'Connectez-vous d\'abord avec Discord', 'unauthorized')
    if (!(await estEligible(db, env, user))) {
      throw new HttpError(403, 'Ce compte ne peut pas devenir propriétaire', 'not_eligible')
    }
    try {
      await db.$transaction(async (tx) => {
        // Clé primaire unique : une seule désignation possible, même en concurrence.
        await tx.setting.create({ data: { key: CLES.setupOwner, value: user.id } })
        if ((await tx.user.count({ where: { role: 'OWNER' } })) > 0) {
          throw new HttpError(409, 'Un propriétaire existe déjà', 'owner_exists')
        }
        await tx.user.update({ where: { id: user.id }, data: { role: 'OWNER' } })
      })
      await memoriserAdresse(c)
    } catch (err) {
      if (estConflitUnicite(err)) throw new HttpError(409, 'Un propriétaire a déjà été désigné', 'owner_exists')
      throw err
    }
    await journaliser(db, {
      action: 'ROLE_CHANGED',
      entityType: 'USER',
      entityId: user.id,
      entityName: user.name,
      userId: user.id,
      details: { de: user.role, vers: 'OWNER', cause: 'setup' },
    })
    return c.json({ ok: true })
  })

  return { api, etat, installationTerminee: () => installationTerminee(db) }
}
