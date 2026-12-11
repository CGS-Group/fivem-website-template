// Authentification : liste blanche des routes better-auth, scopes demandés à
// Discord, recalcul du rôle à la connexion.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Db } from './db.ts'
import type { Env } from './env.ts'
import { creerApp } from './app.ts'
import { creerGestionnaireAuth, routeAuthAutorisee, synchroniserRole } from './auth.ts'
import { creerBaseTest, creerUtilisateur, entetes, envTest, idDiscord, SECRETS_TEST, sourcesTest } from './test/outils.ts'

let db: Db
let fermer: () => Promise<void>

beforeEach(async () => {
  ;({ db, fermer } = await creerBaseTest())
})
afterEach(async () => fermer())

describe('routes better-auth exposées', () => {
  it('n\'ouvre que la connexion Discord et la déconnexion', () => {
    expect(routeAuthAutorisee('POST', '/api/auth/sign-in/social')).toBe(true)
    expect(routeAuthAutorisee('POST', '/api/auth/sign-out')).toBe(true)
    expect(routeAuthAutorisee('GET', '/api/auth/callback/discord')).toBe(true)
    expect(routeAuthAutorisee('GET', '/api/auth/get-session')).toBe(false)
    expect(routeAuthAutorisee('POST', '/api/auth/sign-up/email')).toBe(false)
    expect(routeAuthAutorisee('POST', '/api/auth/update-user')).toBe(false)
    expect(routeAuthAutorisee('GET', '/api/auth/list-accounts')).toBe(false)
    expect(routeAuthAutorisee('POST', '/api/auth/callback/discord')).toBe(false)
  })
})

describe('connexion Discord', () => {
  async function urlAutorisation(env: Env): Promise<URL> {
    const app = creerApp({
      db,
      env,
      secrets: SECRETS_TEST,
      auth: creerGestionnaireAuth(db, env, SECRETS_TEST),
      sources: sourcesTest(),
      dossierStatique: null,
      dev: false,
    })
    const res = await app.request('/api/auth/sign-in/social', {
      method: 'POST',
      headers: entetes(),
      body: JSON.stringify({ provider: 'discord', callbackURL: '/admin' }),
    })
    expect(res.status).toBe(200)
    for (const cookie of res.headers.getSetCookie()) {
      expect(cookie).toMatch(/HttpOnly/i)
      expect(cookie).toMatch(/SameSite=Lax/i)
    }
    return new URL((await res.json()).url)
  }

  const identifiants = { DISCORD_CLIENT_ID: idDiscord(7), DISCORD_CLIENT_SECRET: 'c'.repeat(32) }

  it('demande seulement « identify » sans serveur Discord configuré', async () => {
    const url = await urlAutorisation(envTest(identifiants))
    expect(url.origin).toBe('https://discord.com')
    expect(url.searchParams.get('scope')).toBe('identify')
    expect(url.searchParams.get('redirect_uri')).toBe('http://localhost/api/auth/callback/discord')
  })

  it('ajoute « guilds.members.read » quand DISCORD_GUILD_ID est défini', async () => {
    const url = await urlAutorisation(envTest({ ...identifiants, DISCORD_GUILD_ID: idDiscord(8) }))
    expect(url.searchParams.get('scope')?.split(' ').sort()).toEqual(['guilds.members.read', 'identify'])
  })

  it('refuse les routes better-auth hors liste blanche', async () => {
    const env = envTest(identifiants)
    const app = creerApp({
      db,
      env,
      secrets: SECRETS_TEST,
      auth: creerGestionnaireAuth(db, env, SECRETS_TEST),
      sources: sourcesTest(),
      dossierStatique: null,
      dev: false,
    })
    const res = await app.request('/api/auth/sign-up/email', {
      method: 'POST',
      headers: entetes(),
      body: JSON.stringify({ email: 'a@b.c', password: 'motdepasse-long', name: 'x' }),
    })
    expect(res.status).toBe(404)
    expect(await db.user.count()).toBe(0)
  })
})

describe('recalcul du rôle à la connexion', () => {
  async function compte(n: number, rolesDiscord: string[] | null = null) {
    await db.account.create({
      data: {
        id: `a${n}`,
        userId: `u${n}`,
        providerId: 'discord',
        accountId: idDiscord(n),
        discordRoles: rolesDiscord ? JSON.stringify(rolesDiscord) : null,
      },
    })
  }
  const role = async (n: number) => (await db.user.findUniqueOrThrow({ where: { id: `u${n}` } })).role

  it('applique ADMIN_DISCORD_IDS et journalise le changement', async () => {
    const env = envTest({ ADMIN_DISCORD_IDS: idDiscord(1) })
    await creerUtilisateur(db, 1)
    await compte(1)
    await synchroniserRole(db, env, 'u1')
    expect(await role(1)).toBe('ADMIN')
    const log = await db.activityLog.findFirstOrThrow({ where: { action: 'ROLE_CHANGED' } })
    expect(log.entityId).toBe('u1')
  })

  it('applique les rôles du serveur Discord et retire un rôle perdu', async () => {
    const env = envTest({ DISCORD_GUILD_ID: idDiscord(50), DISCORD_EDITOR_ROLE_ID: idDiscord(51) })
    await creerUtilisateur(db, 2, 'ADMIN')
    await compte(2, [idDiscord(51)])
    await synchroniserRole(db, env, 'u2')
    expect(await role(2)).toBe('EDITOR')
    await db.account.update({ where: { id: 'a2' }, data: { discordRoles: '[]' } })
    await synchroniserRole(db, env, 'u2')
    expect(await role(2)).toBe('USER')
  })

  it('ne retire jamais le rôle OWNER', async () => {
    const env = envTest({ ADMIN_DISCORD_IDS: idDiscord(9) })
    await creerUtilisateur(db, 3, 'OWNER')
    await compte(3)
    await synchroniserRole(db, env, 'u3')
    expect(await role(3)).toBe('OWNER')
    expect(await db.activityLog.count()).toBe(0)
  })

  it('sans source de rôles configurée, le rôle donné à la main reste, un rôle venu d\'une source retirée tombe', async () => {
    await creerUtilisateur(db, 4, 'EDITOR')
    await db.user.update({ where: { id: 'u4' }, data: { manualRole: 'EDITOR' } })
    await compte(4)
    await synchroniserRole(db, envTest(), 'u4')
    expect(await role(4)).toBe('EDITOR')
    expect((await db.user.findUniqueOrThrow({ where: { id: 'u4' } })).discordId).toBe(idDiscord(4))
    await creerUtilisateur(db, 5, 'ADMIN')
    await compte(5)
    await synchroniserRole(db, envTest(), 'u5')
    expect(await role(5)).toBe('USER')
  })
})
