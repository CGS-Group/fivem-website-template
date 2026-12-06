// Assistant d'installation : code obligatoire, un seul propriétaire même en
// concurrence, puis /setup et /api/setup/* fermés (404).
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Db } from './db.ts'
import { appTest, creerBaseTest, creerUtilisateur, entetes, envTest, idDiscord } from './test/outils.ts'
import { CLES, lireReglageTexte } from './settings.ts'
import { dechiffrer } from './crypto.ts'
import { USAGE_SECRET_DISCORD } from './auth.ts'
import { SECRETS_TEST } from './test/outils.ts'

let db: Db
let fermer: () => Promise<void>

beforeEach(async () => {
  ;({ db, fermer } = await creerBaseTest())
})
afterEach(async () => fermer())

type App = ReturnType<typeof appTest>

async function cookieSetup(app: App): Promise<string> {
  const res = await app.request('/api/setup/code', {
    method: 'POST',
    headers: { ...entetes() },
    body: JSON.stringify({ code: 'abcd efgh' }),
  })
  expect(res.status).toBe(200)
  const brut = res.headers.get('set-cookie') ?? ''
  expect(brut).toMatch(/HttpOnly/i)
  expect(brut).toMatch(/SameSite=Lax/i)
  return brut.split(';')[0]
}

const poster = (app: App, chemin: string, corps: unknown, userId?: string, cookie?: string) =>
  app.request(chemin, {
    method: 'POST',
    headers: { ...entetes(userId), ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(corps),
  })

describe('assistant /setup', () => {
  it('refuse un mauvais code et n\'ouvre rien sans le cookie', async () => {
    const app = appTest(db)
    expect((await poster(app, '/api/setup/code', { code: 'ZZZZ-ZZZZ' })).status).toBe(403)
    await creerUtilisateur(db, 1)
    expect((await poster(app, '/api/setup/claim', {}, 'u1')).status).toBe(403)
    expect((await poster(app, '/api/setup/discord', { clientId: idDiscord(5), clientSecret: 'a'.repeat(32) })).status).toBe(403)
    expect(await db.user.count({ where: { role: 'OWNER' } })).toBe(0)
  })

  it('enregistre l\'appli Discord avec le secret chiffré', async () => {
    const app = appTest(db)
    const cookie = await cookieSetup(app)
    const secret = 'S3cr3t-de-test_'.padEnd(32, 'x')
    expect((await poster(app, '/api/setup/discord', { clientId: idDiscord(5), clientSecret: secret }, undefined, cookie)).status).toBe(200)
    expect(await lireReglageTexte(db, CLES.discordClientId)).toBe(idDiscord(5))
    const stocke = await lireReglageTexte(db, CLES.discordClientSecret)
    expect(stocke).not.toContain(secret)
    expect(dechiffrer(stocke!, SECRETS_TEST.authSecret, USAGE_SECRET_DISCORD)).toBe(secret)
  })

  it('refuse d\'écraser les identifiants fournis par l\'environnement', async () => {
    const app = appTest(db, envTest({ DISCORD_CLIENT_ID: idDiscord(7), DISCORD_CLIENT_SECRET: 'b'.repeat(32) }))
    const cookie = await cookieSetup(app)
    expect((await poster(app, '/api/setup/discord', { clientId: idDiscord(5), clientSecret: 'a'.repeat(32) }, undefined, cookie)).status).toBe(409)
  })

  it('deux revendications simultanées : un seul propriétaire, puis /setup fermé', async () => {
    const app = appTest(db)
    await creerUtilisateur(db, 1)
    await creerUtilisateur(db, 2)
    const cookie = await cookieSetup(app)
    expect((await app.request('/setup')).status).toBe(200)
    expect((await poster(app, '/api/setup/claim', {}, undefined, cookie)).status).toBe(401)

    const statuts = (
      await Promise.all([poster(app, '/api/setup/claim', {}, 'u1', cookie), poster(app, '/api/setup/claim', {}, 'u2', cookie)])
    ).map((r) => r.status)
    expect(statuts.sort()).toEqual([200, 409])
    expect(await db.user.count({ where: { role: 'OWNER' } })).toBe(1)

    expect((await app.request('/setup')).status).toBe(404)
    expect((await poster(app, '/api/setup/code', { code: 'ABCD-EFGH' })).status).toBe(404)
    expect((await poster(app, '/api/setup/claim', {}, 'u2', cookie)).status).toBe(404)
    expect(await db.activityLog.count({ where: { action: 'ROLE_CHANGED' } })).toBe(1)
  })

  it('mode liste d\'administrateurs : un compte non listé ne peut pas revendiquer', async () => {
    const app = appTest(db, envTest({ ADMIN_DISCORD_IDS: idDiscord(2) }))
    await creerUtilisateur(db, 1)
    await creerUtilisateur(db, 2)
    const cookie = await cookieSetup(app)
    expect((await poster(app, '/api/setup/claim', {}, 'u1', cookie)).status).toBe(403)
    expect((await poster(app, '/api/setup/claim', {}, 'u2', cookie)).status).toBe(200)
  })

  it('limite les essais de code', async () => {
    const app = appTest(db)
    const statuts: number[] = []
    for (let i = 0; i < 11; i++) statuts.push((await poster(app, '/api/setup/code', { code: 'ZZZZ-ZZZZ' })).status)
    expect(statuts.slice(0, 10).every((s) => s === 403)).toBe(true)
    expect(statuts[10]).toBe(429)
  })
})
