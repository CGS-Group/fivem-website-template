// Comptes et rôles depuis l'administration : liste, rôle manuel, règles de
// nomination (OWNER seul pour ADMIN, dernier OWNER protégé), sessions fermées
// au retrait des droits, journal.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Db } from './db.ts'
import { appTest, creerBaseTest, creerUtilisateur, entetes, envTest, idDiscord } from './test/outils.ts'

let db: Db
let fermer: () => Promise<void>
let app: ReturnType<typeof appTest>

beforeAll(async () => {
  ;({ db, fermer } = await creerBaseTest())
  // u5 est ADMIN par ADMIN_DISCORD_IDS : son rôle calculé est ADMIN.
  app = appTest(db, envTest({ ADMIN_DISCORD_IDS: idDiscord(5) }))
  await creerUtilisateur(db, 1, 'USER')
  await creerUtilisateur(db, 2, 'EDITOR')
  await creerUtilisateur(db, 3, 'ADMIN')
  await creerUtilisateur(db, 4, 'OWNER')
  await creerUtilisateur(db, 5, 'ADMIN')
})
afterAll(async () => fermer())

const changer = (cible: string, role: string | null, acteur: string) =>
  app.request(`/api/admin/utilisateurs/${cible}/role`, { method: 'PATCH', headers: entetes(acteur), body: JSON.stringify({ role }) })

describe('rôles donnés à la main', () => {
  it('liste les comptes avec rôle effectif, manuel et calculé', async () => {
    const res = await app.request('/api/admin/utilisateurs', { headers: entetes('u3') })
    const { sourcesConfigurees, utilisateurs } = await res.json()
    expect(sourcesConfigurees).toBe(true)
    expect(utilisateurs.find((u: { id: string }) => u.id === 'u5')).toMatchObject({ role: 'ADMIN', roleCalcule: 'ADMIN', roleManuel: null })
    expect(utilisateurs.find((u: { id: string }) => u.id === 'u1')).toMatchObject({ role: 'USER', roleCalcule: 'USER' })
  })

  it('un ADMIN nomme un éditeur ; le rôle effectif suit le plus haut des deux', async () => {
    const res = await changer('u1', 'EDITOR', 'u3')
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ role: 'EDITOR', roleManuel: 'EDITOR' })
    // Compte ADMIN par la liste : il ne se rétrograde qu'en le retirant de ADMIN_DISCORD_IDS.
    const refus = await changer('u5', 'EDITOR', 'u4')
    expect(refus.status).toBe(409)
    expect((await refus.json()).code).toBe('admin_from_env')
    expect((await db.user.findUniqueOrThrow({ where: { id: 'u5' } })).manualRole).toBeNull()
  })

  it('seul un OWNER nomme ou retire un ADMIN', async () => {
    expect((await changer('u1', 'ADMIN', 'u3')).status).toBe(403)
    expect((await changer('u3', null, 'u3')).status).toBe(403)
    expect((await changer('u4', 'EDITOR', 'u3')).status).toBe(403)
    expect((await changer('u2', 'ADMIN', 'u4')).status).toBe(200)
    expect((await db.user.findUniqueOrThrow({ where: { id: 'u2' } })).role).toBe('ADMIN')
  })

  it('le dernier OWNER ne peut pas être retiré ; avec deux OWNER, oui', async () => {
    const res = await changer('u4', 'ADMIN', 'u4')
    expect(res.status).toBe(409)
    expect((await res.json()).code).toBe('last_owner')
    expect((await changer('u2', 'OWNER', 'u4')).status).toBe(200)
    expect((await changer('u4', 'ADMIN', 'u2')).status).toBe(200)
    expect((await db.user.findUniqueOrThrow({ where: { id: 'u4' } })).role).toBe('ADMIN')
  })

  it('retirer les droits ferme les sessions ouvertes', async () => {
    await db.session.create({ data: { id: 's1', token: 'jeton-test', userId: 'u1', expiresAt: new Date(Date.now() + 3600_000) } })
    expect(await (await changer('u1', null, 'u2')).json()).toMatchObject({ role: 'USER', roleManuel: null })
    expect(await db.session.count({ where: { userId: 'u1' } })).toBe(0)
  })

  it('refuse un rôle inconnu et un compte introuvable ; journalise chaque changement', async () => {
    expect((await changer('u1', 'USER', 'u2')).status).toBe(422)
    expect((await changer('u1', 'ROOT', 'u2')).status).toBe(422)
    expect((await changer('inconnu', 'EDITOR', 'u2')).status).toBe(404)
    const journal = await db.activityLog.findMany({ where: { action: 'ROLE_CHANGED' } })
    expect(journal.length).toBe(5)
    expect(journal.every((l) => l.entityType === 'USER')).toBe(true)
  })
})
