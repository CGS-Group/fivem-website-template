// La connexion simulée des parcours de bout en bout n'existe qu'avec
// NODE_ENV=test : en production (et en développement), la route répond 404 et
// le cookie est ignoré.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Db } from './db.ts'
import { appTest, creerBaseTest, envTest } from './test/outils.ts'
import { COOKIE_SESSION_TEST, creerSessionTest } from './session-test.ts'

let db: Db
let fermer: () => Promise<void>
beforeAll(async () => {
  ;({ db, fermer } = await creerBaseTest())
})
afterAll(async () => fermer())

const cookieDe = (res: Response) => res.headers.get('set-cookie')?.split(';')[0] ?? ''
/** Requête venue de la boucle locale (socket simulée, comme Playwright sur 127.0.0.1). */
const LOCAL = { incoming: { socket: { remoteAddress: '127.0.0.1', remotePort: 1234, remoteFamily: 'IPv4' } } }

describe('connexion simulée (NODE_ENV=test seulement)', () => {
  it.each(['production', 'development', undefined])('NODE_ENV=%s : désactivée', async (mode) => {
    const env = envTest(mode ? { NODE_ENV: mode } : {})
    expect(creerSessionTest(db, env)).toBeNull()
    const app = appTest(db, env)
    const res = await app.request('/api/test/connexion?role=OWNER', {}, LOCAL)
    expect(res.status).toBe(404)
    expect(res.headers.get('set-cookie')).toBeNull()
    expect(await db.user.count()).toBe(0)
    // Un cookie forgé ne donne aucune session.
    const admin = await app.request('/api/admin/me', { headers: { cookie: `${COOKIE_SESSION_TEST}=nimporte` } }, LOCAL)
    expect(admin.status).toBe(401)
  })

  it('NODE_ENV=test : session OWNER par cookie, rôle inconnu refusé, redirection locale seulement', async () => {
    const app = appTest(db, envTest({ NODE_ENV: 'test', HOST: '127.0.0.1' }))
    expect((await app.request('/api/test/connexion?role=ROOT', {}, LOCAL)).status).toBe(422)
    const res = await app.request('/api/test/connexion?role=OWNER&retour=//evil.example', {}, LOCAL)
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('/admin')
    const me = await app.request('/api/admin/me', { headers: { cookie: cookieDe(res) } }, LOCAL)
    expect(me.status).toBe(200)
    expect(await me.json()).toMatchObject({ user: { role: 'OWNER' } })
    expect((await app.request('/api/admin/me', { headers: { cookie: `${COOKIE_SESSION_TEST}=faux` } }, LOCAL)).status).toBe(401)
    // Le même cookie présenté à travers un proxy (ou depuis une autre machine) ne vaut rien.
    const proxy = await app.request('/api/admin/me', { headers: { cookie: cookieDe(res), 'x-forwarded-for': '203.0.113.9' } }, LOCAL)
    expect(proxy.status).toBe(401)
  })
})
