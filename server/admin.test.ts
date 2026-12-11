// Autorisation des routes d'administration : 401 sans session, 403 sans le
// rôle requis ou depuis une autre origine ; écritures journalisées et cache
// du site vidé.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Db } from './db.ts'
import { appTest, creerBaseTest, creerUtilisateur, entetes, sourcesTest } from './test/outils.ts'
import { purgerCacheSsr } from './ssr.ts'

let db: Db
let fermer: () => Promise<void>
let app: ReturnType<typeof appTest>
const compteurRendu = { n: 0 }

beforeAll(async () => {
  ;({ db, fermer } = await creerBaseTest())
  app = appTest(db, undefined, sourcesTest(compteurRendu))
  await creerUtilisateur(db, 1, 'USER')
  await creerUtilisateur(db, 2, 'EDITOR')
  await creerUtilisateur(db, 3, 'ADMIN')
  await creerUtilisateur(db, 4, 'OWNER')
})
afterAll(async () => fermer())

// [méthode, chemin, rôle minimum]
const ROUTES: [string, string, 'EDITOR' | 'ADMIN' | 'OWNER'][] = [
  ['GET', '/api/admin/me', 'EDITOR'],
  ['GET', '/api/admin/regulations', 'EDITOR'],
  ['POST', '/api/admin/regulations/categories', 'EDITOR'],
  ['PATCH', '/api/admin/regulations/categories/x', 'EDITOR'],
  ['DELETE', '/api/admin/regulations/categories/x', 'ADMIN'],
  ['POST', '/api/admin/regulations/pages', 'EDITOR'],
  ['GET', '/api/admin/regulations/pages/x', 'EDITOR'],
  ['PATCH', '/api/admin/regulations/pages/x', 'EDITOR'],
  ['DELETE', '/api/admin/regulations/pages/x', 'ADMIN'],
  ['GET', '/api/admin/regulations/pages/x/revisions', 'EDITOR'],
  ['POST', '/api/admin/regulations/pages/x/revisions/y/restore', 'EDITOR'],
  ['POST', '/api/admin/regulations/reorder', 'EDITOR'],
  ['GET', '/api/admin/activity', 'ADMIN'],
  ['GET', '/api/admin/contenu', 'EDITOR'],
  ['GET', '/api/admin/contenu/hero', 'EDITOR'],
  ['PUT', '/api/admin/contenu/hero/brouillon', 'EDITOR'],
  ['DELETE', '/api/admin/contenu/hero/brouillon', 'EDITOR'],
  ['POST', '/api/admin/contenu/hero/publier', 'EDITOR'],
  ['GET', '/api/admin/contenu/hero/revisions', 'EDITOR'],
  ['POST', '/api/admin/contenu/hero/revisions/x/restaurer', 'EDITOR'],
  ['GET', '/api/admin/contenu/cgu', 'EDITOR'],
  ['GET', '/api/admin/contenu/reglages', 'ADMIN'],
  ['PUT', '/api/admin/contenu/reglages/brouillon', 'ADMIN'],
  ['POST', '/api/admin/contenu/reglages/publier', 'ADMIN'],
  ['GET', '/api/admin/medias', 'EDITOR'],
  ['POST', '/api/admin/medias', 'EDITOR'],
  ['DELETE', '/api/admin/medias/x', 'EDITOR'],
  ['GET', '/api/admin/utilisateurs', 'ADMIN'],
  ['PATCH', '/api/admin/utilisateurs/x/role', 'ADMIN'],
  ['DELETE', '/api/admin/utilisateurs/x', 'OWNER'],
  ['GET', '/api/admin/adresse', 'ADMIN'],
  ['PUT', '/api/admin/adresse', 'OWNER'],
]

const requete = (methode: string, chemin: string, userId?: string, extra: Record<string, string> = {}) =>
  app.request(chemin, {
    method: methode,
    headers: entetes(userId, extra),
    body: methode === 'GET' || methode === 'DELETE' ? undefined : '{}',
  })

describe('autorisation des routes /api/admin', () => {
  it.each(ROUTES)('%s %s : 401 sans session', async (m, chemin) => {
    expect((await requete(m, chemin)).status).toBe(401)
  })

  it.each(ROUTES)('%s %s : 403 pour un simple utilisateur', async (m, chemin) => {
    expect((await requete(m, chemin, 'u1')).status).toBe(403)
  })

  it.each(ROUTES.filter(([, , r]) => r !== 'EDITOR'))('%s %s : 403 pour un éditeur', async (m, chemin) => {
    expect((await requete(m, chemin, 'u2')).status).toBe(403)
  })

  it.each(ROUTES.filter(([, , r]) => r === 'OWNER'))('%s %s : 403 pour un administrateur', async (m, chemin) => {
    expect((await requete(m, chemin, 'u3')).status).toBe(403)
  })

  it.each(ROUTES)('%s %s : accepté pour le rôle requis (ni 401 ni 403)', async (m, chemin, role) => {
    const res = await requete(m, chemin, { EDITOR: 'u2', ADMIN: 'u3', OWNER: 'u4' }[role])
    expect([401, 403]).not.toContain(res.status)
  })

  it.each(ROUTES.filter(([m]) => m !== 'GET'))('%s %s : 403 depuis une autre origine', async (m, chemin) => {
    expect((await requete(m, chemin, 'u4', { origin: 'https://evil.example' })).status).toBe(403)
    const sansOrigine = await app.request(chemin, {
      method: m,
      headers: { 'content-type': 'application/json', 'x-test-user': 'u4' },
      body: m === 'DELETE' ? undefined : '{}',
    })
    expect(sansOrigine.status).toBe(403)
  })

  it('refuse un corps qui n\'est pas du JSON (formulaire inter-sites)', async () => {
    const res = await app.request('/api/admin/regulations/categories', {
      method: 'POST',
      headers: { origin: 'http://localhost', 'content-type': 'application/x-www-form-urlencoded', 'x-test-user': 'u2' },
      body: 'slug=a&title=b',
    })
    expect(res.status).toBe(415)
  })
})

describe('écritures du règlement', () => {
  it('création, révision, restauration, journal et purge du cache du site', async () => {
    const post = (chemin: string, corps: unknown, methode = 'POST') =>
      app.request(chemin, { method: methode, headers: entetes('u2'), body: JSON.stringify(corps) })

    // Une page publique en cache…
    purgerCacheSsr()
    await app.request('/')
    await app.request('/')
    expect(compteurRendu.n).toBe(1)

    const cat = await (await post('/api/admin/regulations/categories', { slug: 'general', title: 'Général' })).json()
    expect(cat.slug).toBe('general')
    expect((await post('/api/admin/regulations/categories', { slug: 'general', title: 'Doublon' })).status).toBe(409)

    // … est recalculée après l'écriture.
    await app.request('/')
    expect(compteurRendu.n).toBe(2)

    const page = await (
      await post('/api/admin/regulations/pages', {
        categoryId: cat.id,
        slug: 'regles',
        title: 'Règles',
        published: true,
        content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'v1', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] }] }] },
      })
    ).json()
    const stockee = await db.regulationPage.findUniqueOrThrow({ where: { id: page.id } })
    expect(JSON.stringify(stockee.content)).not.toContain('javascript:')

    const v2 = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'v2' }] }] }
    expect((await post(`/api/admin/regulations/pages/${page.id}`, { content: v2, revisionMessage: 'maj' }, 'PATCH')).status).toBe(200)
    const { revisions } = await (await app.request(`/api/admin/regulations/pages/${page.id}/revisions`, { headers: entetes('u2') })).json()
    expect(revisions).toHaveLength(1)
    expect(revisions[0].message).toBe('maj')

    const restauree = await (await post(`/api/admin/regulations/pages/${page.id}/revisions/${revisions[0].id}/restore`, {})).json()
    expect(JSON.stringify(restauree.content)).toContain('v1')
    expect(await db.regulationPageRevision.count({ where: { pageId: page.id } })).toBe(2)

    // API publique : même forme qu'avant.
    const arbre = await (await app.request('/api/public/regulations')).json()
    expect(arbre.categories[0].pages[0]).toMatchObject({ slug: 'regles', title: 'Règles' })
    const publique = await (await app.request('/api/public/regulations/general/regles')).json()
    expect(publique).toMatchObject({ category: { slug: 'general' }, page: { slug: 'regles', updatedBy: { displayName: 'Membre 2' } }, prev: null, next: null })
    const recherche = await (await app.request('/api/public/regulations/search?q=regles')).json()
    expect(recherche.hits[0]).toMatchObject({ slug: 'regles', categorySlug: 'general' })

    // Suppression : réservée aux administrateurs, en cascade.
    expect((await app.request(`/api/admin/regulations/categories/${cat.id}`, { method: 'DELETE', headers: entetes('u2') })).status).toBe(403)
    expect((await app.request(`/api/admin/regulations/categories/${cat.id}`, { method: 'DELETE', headers: entetes('u3') })).status).toBe(200)
    expect(await db.regulationPage.count()).toBe(0)
    expect(await db.regulationPageRevision.count()).toBe(0)

    const actions = (await db.activityLog.findMany({ orderBy: { createdAt: 'asc' } })).map((l) => `${l.action}:${l.entityType}`)
    expect(actions).toEqual([
      'CREATED:REGULATION_CATEGORY',
      'CREATED:REGULATION_PAGE',
      'UPDATED:REGULATION_PAGE',
      'RESTORED:REGULATION_PAGE',
      'DELETED:REGULATION_CATEGORY',
    ])
  })
})
