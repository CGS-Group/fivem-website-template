// Connexion Discord avec better-auth, montée sous /api/auth.
//
// - Scope `identify` seul ; `guilds.members.read` en plus si DISCORD_GUILD_ID
//   est configuré (lecture des rôles du membre à chaque connexion).
// - Discord ne donne pas l'e-mail avec `identify` : better-auth exigeant une
//   adresse, on stocke <id Discord>@discord.invalid (domaine réservé, jamais routé).
// - ID et secret de l'appli : variables d'environnement (prioritaires) ou
//   réglages saisis dans l'assistant /setup (secret chiffré).
// - Une instance better-auth par adresse publique du site (l'URL de retour
//   OAuth en dépend), recréée si les identifiants Discord changent.
// - Le rôle est recalculé après chaque connexion (cf. roles.ts).
import { betterAuth } from 'better-auth/minimal'
import { prismaAdapter } from 'better-auth/adapters/prisma'
import type { Db } from './db.ts'
import type { Env } from './env.ts'
import type { Secrets } from './secrets.ts'
import { CLES, lireReglageTexte } from './settings.ts'
import { dechiffrer } from './crypto.ts'
import { lireRolesEnregistres, rolesDuMembre } from './discord.ts'
import { calculerRole, normaliserRole, type ConfigRoles } from './roles.ts'
import { journaliser } from './audit.ts'
import { log } from './log.ts'
import type { UtilisateurSession } from './http.ts'

export const USAGE_SECRET_DISCORD = 'discord-client-secret'
/** En-tête interne portant l'IP du client (posé par le serveur, jamais par le client). */
export const ENTETE_IP_CLIENT = 'x-fwt-client-ip'
export const BASE_AUTH = '/api/auth'
const TAILLE_MAX_INSTANCES = 4

export interface IdentifiantsDiscord {
  clientId: string
  clientSecret: string
  source: 'env' | 'setup'
}

/** Routes better-auth exposées ; tout le reste répond 404. */
export function routeAuthAutorisee(methode: string, chemin: string): boolean {
  const route = chemin.slice(BASE_AUTH.length)
  if (methode === 'POST') return route === '/sign-in/social' || route === '/sign-out'
  if (methode === 'GET') return route === '/callback/discord' || route === '/get-session' || route === '/error' || route === '/ok'
  return false
}

export function configRoles(env: Env): ConfigRoles {
  return {
    adminIds: env.ADMIN_DISCORD_IDS,
    guild: env.DISCORD_GUILD_ID
      ? { adminRoleId: env.DISCORD_ADMIN_ROLE_ID, editorRoleId: env.DISCORD_EDITOR_ROLE_ID }
      : null,
  }
}

/** Recalcule le rôle d'un utilisateur à partir de son compte Discord (après connexion). */
export async function synchroniserRole(db: Db, env: Env, userId: string): Promise<void> {
  const [user, compte] = await Promise.all([
    db.user.findUnique({ where: { id: userId } }),
    db.account.findFirst({ where: { userId, providerId: 'discord' } }),
  ])
  if (!user || !compte) return
  const discordId = compte.accountId
  const nouveau = calculerRole(
    user.role,
    discordId,
    lireRolesEnregistres(compte.discordRoles),
    configRoles(env),
    user.manualRole,
  )
  await db.user.update({
    where: { id: userId },
    data: { role: nouveau, discordId, lastLoginAt: new Date() },
  })
  if (nouveau !== normaliserRole(user.role)) {
    await journaliser(db, {
      action: 'ROLE_CHANGED',
      entityType: 'USER',
      entityId: userId,
      entityName: user.name,
      actorLabel: 'system',
      details: { de: user.role, vers: nouveau, cause: 'connexion' },
    })
  }
}

function creerInstance(db: Db, env: Env, secrets: Secrets, siteUrl: string, discord: IdentifiantsDiscord | null) {
  const guildId = env.DISCORD_GUILD_ID
  return betterAuth({
    appName: 'FiveM Website Template',
    baseURL: siteUrl,
    basePath: BASE_AUTH,
    secret: secrets.authSecret,
    database: prismaAdapter(db, { provider: 'sqlite' }),
    trustedOrigins: [siteUrl],
    telemetry: { enabled: false },
    emailAndPassword: { enabled: false },
    socialProviders: discord
      ? {
          discord: {
            clientId: discord.clientId,
            clientSecret: discord.clientSecret,
            disableDefaultScope: true,
            scope: guildId ? ['identify', 'guilds.members.read'] : ['identify'],
            mapProfileToUser: (profile) => ({
              email: `${profile.id}@discord.invalid`,
              emailVerified: false,
            }),
            // Rôles du serveur Discord, relus à chaque connexion et stockés
            // sur le compte ; le rôle applicatif en est déduit juste après.
            getAccountFields: async (tokens) => ({
              discordRoles:
                guildId && tokens.accessToken ? JSON.stringify(await rolesDuMembre(tokens.accessToken, guildId)) : null,
            }),
          },
        }
      : {},
    user: {
      additionalFields: {
        role: { type: 'string', required: false, defaultValue: 'USER', input: false },
        discordId: { type: 'string', required: false, input: false },
        lastLoginAt: { type: 'date', required: false, input: false },
      },
    },
    account: {
      encryptOAuthTokens: true,
      accountLinking: { enabled: false },
      additionalFields: {
        discordRoles: { type: 'string', required: false },
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
    },
    rateLimit: { enabled: true, window: 60, max: 60 },
    onAPIError: { errorURL: '/admin/connexion' },
    advanced: {
      // Cookies HttpOnly, SameSite=Lax ; Secure (et préfixe __Secure-) en HTTPS.
      useSecureCookies: siteUrl.startsWith('https://'),
      defaultCookieAttributes: { httpOnly: true, sameSite: 'lax' },
      ipAddress: { ipAddressHeaders: [ENTETE_IP_CLIENT] },
      // Contrôles d'origine et anti-CSRF toujours actifs : sans ces deux
      // valeurs explicites, better-auth les coupe dès que NODE_ENV=test ou
      // qu'une variable TEST est définie (adresse de retour vers un site
      // tiers acceptée, cf. server/securite.test.ts, S5).
      disableOriginCheck: false,
      disableCSRFCheck: false,
    },
    databaseHooks: {
      session: {
        create: {
          after: async (session) => {
            try {
              await synchroniserRole(db, env, session.userId)
            } catch (err) {
              log.error('Attribution du rôle impossible après connexion', err)
            }
          },
        },
      },
    },
  })
}

export type InstanceAuth = ReturnType<typeof creerInstance>

export function creerGestionnaireAuth(db: Db, env: Env, secrets: Secrets) {
  const instances = new Map<string, InstanceAuth>()
  let identifiants: Promise<IdentifiantsDiscord | null> | null = null

  async function chargerIdentifiants(): Promise<IdentifiantsDiscord | null> {
    if (env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET) {
      return { clientId: env.DISCORD_CLIENT_ID, clientSecret: env.DISCORD_CLIENT_SECRET, source: 'env' }
    }
    const [clientId, secretChiffre] = await Promise.all([
      lireReglageTexte(db, CLES.discordClientId),
      lireReglageTexte(db, CLES.discordClientSecret),
    ])
    if (!clientId || !secretChiffre) return null
    try {
      return { clientId, clientSecret: dechiffrer(secretChiffre, secrets.authSecret, USAGE_SECRET_DISCORD), source: 'setup' }
    } catch {
      log.warn(
        'Le secret Discord enregistré ne peut pas être déchiffré (AUTH_SECRET a changé ?) : ressaisissez-le dans /setup.',
      )
      return null
    }
  }

  return {
    /** Identifiants Discord en vigueur (env prioritaire), ou null. */
    identifiants(): Promise<IdentifiantsDiscord | null> {
      identifiants ??= chargerIdentifiants().catch((err) => {
        identifiants = null
        throw err
      })
      return identifiants
    },

    /** À appeler après une modification des identifiants Discord. */
    invalider(): void {
      identifiants = null
      instances.clear()
    },

    async instance(siteUrl: string): Promise<InstanceAuth> {
      const existante = instances.get(siteUrl)
      if (existante) return existante
      const auth = creerInstance(db, env, secrets, siteUrl, await this.identifiants())
      if (instances.size >= TAILLE_MAX_INSTANCES) {
        const plusAncienne = instances.keys().next().value
        if (plusAncienne !== undefined) instances.delete(plusAncienne)
      }
      instances.set(siteUrl, auth)
      return auth
    },

    /** Utilisateur connecté d'après les cookies de la requête, ou null. */
    async session(siteUrl: string, entetes: Headers): Promise<UtilisateurSession | null> {
      const auth = await this.instance(siteUrl)
      const resultat = await auth.api.getSession({ headers: entetes }).catch(() => null)
      if (!resultat?.user) return null
      const u = resultat.user as typeof resultat.user & { role?: unknown; discordId?: string | null }
      return {
        id: u.id,
        name: u.name,
        image: u.image ?? null,
        role: normaliserRole(u.role),
        discordId: u.discordId ?? null,
      }
    },
  }
}

export type GestionnaireAuth = ReturnType<typeof creerGestionnaireAuth>
