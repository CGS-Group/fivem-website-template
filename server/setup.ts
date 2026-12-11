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
// Mode secours : si, après l'installation, le secret Discord enregistré ne se
// déchiffre plus (AUTH_SECRET changé, secrets.json perdu) et que
// l'environnement ne fournit pas DISCORD_CLIENT_ID / DISCORD_CLIENT_SECRET,
// plus personne ne peut se connecter. Le serveur affiche alors dans ses
// journaux un code de secours (même format, mêmes protections que le code
// d'installation : essais limités, comparaison à temps constant), et seule
// l'étape « application Discord » de l'assistant est rouverte : ni premier
// propriétaire, ni adresse. Après la ressaisie, le mode reste ouvert (même
// code, mêmes limites) tant qu'aucune connexion Discord n'a réussi : une
// ressaisie erronée peut être corrigée. Il se referme à la première session
// créée (marqueur CLES.secoursEnAttente, effacé par auth.ts).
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
import { log } from './log.ts'
import { HttpError, lireCorps, nonTrouve, type AppEnv, type UtilisateurSession } from './http.ts'
import type { LimiteurDebit } from './rate-limit.ts'
import { USAGE_SECRET_DISCORD, type GestionnaireAuth } from './auth.ts'
import { estHttps } from './site-url.ts'
import type { AdresseSite } from './adresse-site.ts'
import type { SetupState } from '../src/admin/types.ts'

const COOKIE_SETUP = 'fwt_setup'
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

/** Variables des routes de l'assistant : mode secours de la requête. */
type EnvSetup = { Variables: AppEnv['Variables'] & { setupSecours: boolean } }

export async function installationTerminee(db: Db): Promise<boolean> {
  if ((await db.user.count({ where: { role: 'OWNER' } })) > 0) return true
  return (await db.setting.count({ where: { key: CLES.setupOwner } })) > 0
}

/**
 * Au démarrage : AUTH_SECRET vient d'être généré alors que la base contient
 * déjà une installation (propriétaire désigné ou secret Discord chiffré). Le
 * plus souvent secrets.json a été perdu ou la variable AUTH_SECRET retirée :
 * avertissement fort, avec la marche à suivre (mode secours).
 */
export async function avertirSecretNeuf(
  db: Db,
  secrets: Pick<Secrets, 'authSecretGenere' | 'fichier'>,
  avertir: (m: string) => void,
): Promise<void> {
  if (!secrets.authSecretGenere) return
  const installation = await db.setting.count({ where: { key: { in: [CLES.setupOwner, CLES.discordClientSecret] } } })
  if (installation === 0) return
  avertir('')
  avertir('ATTENTION : un nouveau secret de session (AUTH_SECRET) vient d\'être généré, alors que la base contient déjà une installation.')
  avertir(`  secrets.json a été perdu ou remplacé, ou la variable AUTH_SECRET n'est plus fournie (${secrets.fichier}).`)
  avertir('  Toutes les sessions sont fermées et le secret Discord enregistré ne peut plus être déchiffré.')
  avertir('  Si possible, restaurez l\'ancien secrets.json ou redéfinissez l\'ancien AUTH_SECRET, puis redémarrez.')
  avertir('  Sinon, utilisez le mode secours : ressaisissez l\'application Discord dans /setup avec le code de secours (cf. SECURITY.md).')
  avertir('')
}

/**
 * Mode secours : installation terminée, identifiants Discord absents de
 * l'environnement, et secret Discord enregistré indéchiffrable (« ouvert »),
 * ou ressaisi sans connexion réussie depuis (« en attente »). null sinon.
 */
export async function etatSecours(
  db: Db,
  env: Env,
  auth: Pick<GestionnaireAuth, 'etatSecretDiscord'>,
): Promise<'ouvert' | 'en-attente' | null> {
  if (env.DISCORD_CLIENT_ID || env.DISCORD_CLIENT_SECRET) return null
  const etat = await auth.etatSecretDiscord()
  let mode: 'ouvert' | 'en-attente' | null = null
  if (etat === 'indechiffrable') mode = 'ouvert'
  else if (etat === 'ok' && (await lireReglageTexte(db, CLES.secoursEnAttente)) !== null) mode = 'en-attente'
  return mode && (await installationTerminee(db)) ? mode : null
}

/** Mode secours actif (ouvert ou en attente d'une première connexion), cf. etatSecours. */
export async function modeSecoursActif(db: Db, env: Env, auth: Pick<GestionnaireAuth, 'etatSecretDiscord'>): Promise<boolean> {
  return (await etatSecours(db, env, auth)) !== null
}

export function modeSetup(env: Env): ModeSetup {
  if (env.ADMIN_DISCORD_IDS.length > 0) return 'liste-admins'
  if (env.DISCORD_GUILD_ID && env.DISCORD_ADMIN_ROLE_ID) return 'role-discord'
  return 'premier-connecte'
}

/** Le compte connecté peut-il devenir propriétaire ? */
async function estEligible(db: Db, env: Env, user: UtilisateurSession): Promise<boolean> {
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
  /** Code du mode secours (affiché dans les journaux au démarrage). */
  codeSecours: string
}) {
  const { db, env, secrets, auth, limiteur, adresse, codeSecours } = deps

  /** Enregistre l'adresse vue pendant l'installation (sauf si SITE_URL est fixée). */
  async function memoriserAdresse<E extends AppEnv>(c: Context<E>): Promise<void> {
    if (!env.SITE_URL) await adresse.enregistrer(c.var.siteUrl)
  }
  // Clé du cookie liée au code : un nouveau code invalide les anciens cookies.
  // Le cookie du mode secours a sa propre clé : celui de l'installation ne
  // l'ouvre pas.
  const usageCookie = `setup-cookie:${secrets.setupCode}`
  const usageCookieSecours = `secours-cookie:${codeSecours}`

  const modeSecours = () => modeSecoursActif(db, env, auth)

  function codeValide<E extends AppEnv>(c: Context<E>, secours: boolean): boolean {
    const valeur = getCookie(c, COOKIE_SETUP)
    const signe = valeur ? verifierSignature(valeur, secrets.authSecret, secours ? usageCookieSecours : usageCookie) : null
    const expire = Number(signe?.split(':')[1])
    return signe?.startsWith('ok:') === true && Number.isFinite(expire) && expire > Date.now()
  }

  /** Assistant ouvert : avant l'installation (false) ou en mode secours (true) ; 404 sinon. */
  async function exigerOuvert(etapeDiscord: boolean): Promise<boolean> {
    if (!(await installationTerminee(db))) return false
    if (etapeDiscord && (await modeSecours())) return true
    throw nonTrouve()
  }

  function exigerCode<E extends AppEnv>(c: Context<E>, secours: boolean): void {
    if (!codeValide(c, secours)) {
      throw new HttpError(403, secours ? 'Saisissez d\'abord le code de secours' : 'Saisissez d\'abord le code d\'installation', 'setup_code_required')
    }
  }

  /** État de l'assistant pour la page /setup. */
  async function etat(c: Context<AppEnv>, erreur: string | null): Promise<SetupState> {
    const [identifiants, clientIdReglage, user, modeSecoursCourant] = await Promise.all([
      auth.identifiants(),
      lireReglageTexte(db, CLES.discordClientId),
      c.var.session(),
      etatSecours(db, env, auth),
    ])
    const secours = modeSecoursCourant !== null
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
      codeVerified: codeValide(c, secours),
      secours,
      secoursEnAttente: modeSecoursCourant === 'en-attente',
      user: !secours && user ? { name: user.name, image: user.image } : null,
      mode: modeSetup(env),
      eligible: !secours && user ? await estEligible(db, env, user) : false,
      error: erreur,
    }
  }

  const api = new Hono<EnvSetup>()

  api.use('*', async (c, next) => {
    // Mode secours : seules les étapes « code » et « application Discord ».
    const etapeDiscord = c.req.method === 'POST' && /\/(code|discord)$/.test(c.req.path)
    c.set('setupSecours', await exigerOuvert(etapeDiscord))
    await next()
  })

  api.post('/code', async (c) => {
    const secours = c.var.setupSecours
    const attente = limiteur.consommer(`setup-code:${c.var.clientIp}`, 10, 15 * 60)
    if (attente) throw new HttpError(429, `Trop d'essais, réessayez dans ${Math.ceil(attente / 60)} min`, 'rate_limited')
    const { code } = await lireCorps(c, CodeSchema)
    const attendu = secours ? codeSecours : secrets.setupCode
    if (!egaliteConstante(normaliserCode(code), normaliserCode(attendu))) {
      throw new HttpError(403, secours ? 'Code de secours incorrect' : 'Code d\'installation incorrect', 'bad_setup_code')
    }
    // En mode secours, l'adresse du site n'est pas rouverte.
    if (!secours) await memoriserAdresse(c)
    const expire = Date.now() + DUREE_COOKIE_S * 1000
    setCookie(c, COOKIE_SETUP, signer(`ok:${expire}`, secrets.authSecret, secours ? usageCookieSecours : usageCookie), {
      httpOnly: true,
      secure: estHttps(c.var.siteUrl),
      sameSite: 'Lax',
      path: '/',
      maxAge: DUREE_COOKIE_S,
    })
    return c.json({ ok: true })
  })

  api.post('/discord', async (c) => {
    const secours = c.var.setupSecours
    exigerCode(c, secours)
    if (env.DISCORD_CLIENT_ID) {
      throw new HttpError(409, 'Les identifiants Discord sont fournis par les variables d\'environnement', 'discord_from_env')
    }
    const corps = await lireCorps(c, DiscordSchema)
    await ecrireReglage(db, CLES.discordClientId, corps.clientId)
    await ecrireReglage(db, CLES.discordClientSecret, chiffrer(corps.clientSecret, secrets.authSecret, USAGE_SECRET_DISCORD))
    // Mode secours : reste ouvert jusqu'à la première connexion réussie.
    if (secours) await ecrireReglage(db, CLES.secoursEnAttente, new Date().toISOString())
    auth.invalider()
    await journaliser(db, {
      action: 'UPDATED',
      entityType: 'SETTINGS',
      entityId: 'discord',
      entityName: 'Application Discord',
      actorLabel: secours ? 'secours' : 'setup',
      details: { clientId: corps.clientId, ...(secours ? { cause: 'secret indéchiffrable (mode secours)' } : {}) },
    })
    if (secours) log.info('Mode secours : application Discord ressaisie. Le mode reste ouvert jusqu\'à la première connexion réussie.')
    return c.json({ ok: true })
  })

  api.post('/claim', async (c) => {
    exigerCode(c, false)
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

  return { api, etat, modeSecours, installationTerminee: () => installationTerminee(db) }
}
