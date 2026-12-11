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
// - Le rôle est recalculé à chaque connexion et à chaque démarrage (cf.
//   roles.ts) ; quand il baisse, les sessions du compte sont fermées.
// - Sessions à durée de vie absolue (jamais prolongées) : 7 jours, 24 h quand
//   le rôle vient des rôles du serveur Discord (relus seulement à la connexion).
import { betterAuth } from 'better-auth/minimal'
import { prismaAdapter } from 'better-auth/adapters/prisma'
import type { Db } from './db.ts'
import type { Env } from './env.ts'
import type { Secrets } from './secrets.ts'
import { CLES, lireReglageTexte } from './settings.ts'
import { dechiffrer } from './crypto.ts'
import { lireRolesEnregistres, rolesDuMembre } from './discord.ts'
import { calculerRole, normaliserRole, rangInferieur, roleVientDuServeur, type ConfigRoles, type Role } from './roles.ts'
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
  if (methode === 'GET') return route === '/callback/discord' || route === '/error' || route === '/ok'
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

/** Durée de vie absolue d'une session (jamais prolongée). */
export const DUREE_SESSION_S = 60 * 60 * 24 * 7
/** Durée de vie d'une session dont le rôle vient des rôles du serveur Discord. */
export const DUREE_SESSION_ROLE_DISCORD_S = 60 * 60 * 24
/** Intervalle de la purge des sessions expirées. */
const INTERVALLE_PURGE_SESSIONS_MS = 24 * 60 * 60 * 1000

/**
 * Supprime les sessions expirées (adresse IP et navigateur qu'elles gardent
 * compris), et les vérifications better-auth expirées (états OAuth jamais
 * terminés). Renvoie le nombre de sessions supprimées.
 */
export async function purgerSessionsExpirees(db: Db, maintenant = new Date()): Promise<number> {
  const { count } = await db.session.deleteMany({ where: { expiresAt: { lte: maintenant } } })
  await db.verification.deleteMany({ where: { expiresAt: { lte: maintenant } } })
  return count
}

/**
 * Purge des sessions expirées tout de suite, puis une fois par jour. La
 * minuterie ne retient pas le processus ; une erreur est journalisée.
 */
export function planifierPurgeSessions(db: Db): NodeJS.Timeout {
  const purger = () =>
    purgerSessionsExpirees(db).then(
      (n) => {
        if (n > 0) log.info(`Sessions expirées supprimées : ${n}`)
      },
      (err) => log.error('Purge des sessions expirées impossible', err),
    )
  void purger()
  return setInterval(() => void purger(), INTERVALLE_PURGE_SESSIONS_MS).unref()
}

const COMPTE_DISCORD = { accounts: { where: { providerId: 'discord' }, select: { accountId: true, discordRoles: true } } } as const

type ResultatRole = { role: Role; roleDuServeur: boolean }

/**
 * Applique le rôle calculé avec la configuration courante. Lecture du compte,
 * écriture du rôle et fermeture des sessions (si le rôle baisse) dans une même
 * transaction ; le changement est journalisé ensuite. null si le compte
 * n'existe pas, ou, à la connexion, s'il n'a pas de compte Discord.
 */
async function appliquerRole(
  db: Db,
  env: Env,
  userId: string,
  cause: 'connexion' | 'demarrage',
): Promise<ResultatRole | null> {
  const config = configRoles(env)
  const r = await db.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { id: userId }, include: COMPTE_DISCORD })
    const compte = user?.accounts[0]
    if (!user || (cause === 'connexion' && !compte)) return null
    const discordId = cause === 'connexion' ? compte!.accountId : (user.discordId ?? compte?.accountId ?? null)
    const rolesDiscord = lireRolesEnregistres(compte?.discordRoles)
    const avant = normaliserRole(user.role)
    const nouveau = calculerRole(user.role, discordId ?? '', rolesDiscord, config, user.manualRole)
    const donnees = cause === 'connexion' ? { discordId: discordId!, lastLoginAt: new Date() } : {}
    if (nouveau !== user.role || cause === 'connexion') {
      await tx.user.update({ where: { id: user.id }, data: { role: nouveau, ...donnees } })
    }
    if (rangInferieur(nouveau, avant)) await tx.session.deleteMany({ where: { userId: user.id } })
    return {
      role: nouveau,
      roleDuServeur: roleVientDuServeur(nouveau, discordId, rolesDiscord, config, user.manualRole),
      journal: nouveau !== avant ? { nom: user.name, de: user.role } : null,
    }
  })
  if (!r) return null
  if (r.journal) {
    await journaliser(db, {
      action: 'ROLE_CHANGED',
      entityType: 'USER',
      entityId: userId,
      entityName: r.journal.nom,
      actorLabel: 'system',
      details: { de: r.journal.de, vers: r.role, cause },
    })
  }
  return { role: r.role, roleDuServeur: r.roleDuServeur }
}

/**
 * Recalcule le rôle d'un utilisateur à partir de son compte Discord, à la
 * connexion (avant la création de la session : si le rôle baisse, les autres
 * sessions du compte sont fermées). null sans compte Discord.
 */
export function synchroniserRole(db: Db, env: Env, userId: string): Promise<ResultatRole | null> {
  return appliquerRole(db, env, userId, 'connexion')
}

/**
 * Au démarrage : recalcule le rôle de tous les comptes avec la configuration
 * courante (ID retiré de ADMIN_DISCORD_IDS, variable supprimée…), ferme les
 * sessions des comptes dont le rôle baisse, et ramène à 24 h les sessions des
 * comptes dont le rôle vient des rôles du serveur Discord. Une erreur est
 * journalisée sans bloquer le démarrage. Renvoie le nombre de rôles modifiés.
 */
export async function recalculerRoles(db: Db, env: Env, maintenant = Date.now()): Promise<number> {
  const limiteCourte = new Date(maintenant + DUREE_SESSION_ROLE_DISCORD_S * 1000)
  let modifies = 0
  let comptes: { id: string; role: string }[]
  try {
    comptes = await db.user.findMany({ where: { role: { not: 'OWNER' } }, select: { id: true, role: true } })
  } catch (err) {
    log.error('Recalcul des rôles au démarrage impossible', err)
    return 0
  }
  for (const { id, role: avant } of comptes) {
    try {
      const r = await appliquerRole(db, env, id, 'demarrage')
      if (!r) continue
      if (r.role !== avant) modifies++
      if (r.roleDuServeur) {
        await db.session.updateMany({ where: { userId: id, expiresAt: { gt: limiteCourte } }, data: { expiresAt: limiteCourte } })
      }
    } catch (err) {
      log.error(`Recalcul du rôle impossible au démarrage (compte ${id})`, err)
    }
  }
  return modifies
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
            // Lecture impossible (panne, limite de débit) : champ omis, les
            // rôles déjà mémorisés sont gardés (pas de rétrogradation à tort).
            getAccountFields: async (tokens): Promise<{ discordRoles?: string | null }> => {
              if (!guildId || !tokens.accessToken) return { discordRoles: null }
              const roles = await rolesDuMembre(tokens.accessToken, guildId)
              return roles === null ? {} : { discordRoles: JSON.stringify(roles) }
            },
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
      expiresIn: DUREE_SESSION_S,
      // Durée de vie absolue : une session qui sert n'est jamais prolongée
      // (le rôle est relu à la connexion suivante, cf. AUTH-1).
      disableSessionRefresh: true,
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
          // Rôle recalculé juste avant la création de la session : s'il baisse,
          // les sessions existantes du compte sont fermées ; s'il vient des
          // rôles du serveur Discord, la session dure 24 h au plus.
          before: async (session) => {
            const courte = () => {
              const limite = new Date(Date.now() + DUREE_SESSION_ROLE_DISCORD_S * 1000)
              return new Date(session.expiresAt) > limite ? { data: { ...session, expiresAt: limite } } : { data: session }
            }
            try {
              const r = await synchroniserRole(db, env, session.userId)
              if (r?.roleDuServeur) return courte()
            } catch (err) {
              // Rôle non vérifié : session courte, le rôle sera relu à la prochaine connexion.
              log.error('Attribution du rôle impossible à la connexion (session limitée à 24 h)', err)
              return courte()
            }
            return { data: session }
          },
          // Session créée : première connexion réussie après une ressaisie en
          // mode secours, qui se referme (cf. setup.ts).
          after: async () => {
            try {
              const { count } = await db.setting.deleteMany({ where: { key: CLES.secoursEnAttente } })
              if (count > 0) log.info('Mode secours refermé : connexion Discord réussie.')
            } catch (err) {
              log.error('Mode secours : marqueur impossible à effacer', err)
            }
          },
        },
      },
    },
  })
}

export type InstanceAuth = ReturnType<typeof creerInstance>

/**
 * État du secret de l'application Discord : fourni par l'environnement,
 * enregistré et lisible, absent, ou enregistré mais indéchiffrable avec
 * AUTH_SECRET (secret changé, secrets.json perdu : cf. mode secours, setup.ts).
 */
export type EtatSecretDiscord = 'env' | 'ok' | 'absent' | 'indechiffrable'

export function creerGestionnaireAuth(db: Db, env: Env, secrets: Secrets) {
  const instances = new Map<string, InstanceAuth>()
  // Un seul avertissement par démarrage, quel que soit le nombre de rechargements.
  let indechiffrableSignale = false
  let chargement: Promise<{ identifiants: IdentifiantsDiscord | null; etat: EtatSecretDiscord }> | null = null

  async function chargerIdentifiants(): Promise<{ identifiants: IdentifiantsDiscord | null; etat: EtatSecretDiscord }> {
    if (env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET) {
      return { identifiants: { clientId: env.DISCORD_CLIENT_ID, clientSecret: env.DISCORD_CLIENT_SECRET, source: 'env' }, etat: 'env' }
    }
    const [clientId, secretChiffre] = await Promise.all([
      lireReglageTexte(db, CLES.discordClientId),
      lireReglageTexte(db, CLES.discordClientSecret),
    ])
    if (!clientId || !secretChiffre) return { identifiants: null, etat: 'absent' }
    try {
      const clientSecret = dechiffrer(secretChiffre, secrets.authSecret, USAGE_SECRET_DISCORD)
      return { identifiants: { clientId, clientSecret, source: 'setup' }, etat: 'ok' }
    } catch {
      if (!indechiffrableSignale) {
        indechiffrableSignale = true
        log.warn(
          'Le secret Discord enregistré ne peut pas être déchiffré (AUTH_SECRET a changé, ou secrets.json a été perdu) : connexion Discord impossible. Ressaisissez-le dans /setup avec le code de secours affiché au démarrage du serveur, ou fournissez DISCORD_CLIENT_ID et DISCORD_CLIENT_SECRET par l\'environnement.',
        )
      }
      return { identifiants: null, etat: 'indechiffrable' }
    }
  }

  function charger() {
    chargement ??= chargerIdentifiants().catch((err) => {
      chargement = null
      throw err
    })
    return chargement
  }

  return {
    /** Identifiants Discord en vigueur (env prioritaire), ou null. */
    async identifiants(): Promise<IdentifiantsDiscord | null> {
      return (await charger()).identifiants
    },

    /** État du secret Discord (cf. EtatSecretDiscord). */
    async etatSecretDiscord(): Promise<EtatSecretDiscord> {
      return (await charger()).etat
    },

    /** À appeler après une modification des identifiants Discord. */
    invalider(): void {
      chargement = null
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
