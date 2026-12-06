import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { assemblerPage } from './html.ts'
import { entreesSitemap, sitemapXml } from './seo.ts'
import { creerBaseTest } from './test/outils.ts'
import type { Db } from './db.ts'

const GABARIT = `<!doctype html><html lang="fr"><head>
    <meta name="viewport" content="width=device-width" />
    <title>Accueil</title>
    <meta name="description" content="Description de l'accueil" />
    <link rel="canonical" href="__SITE_URL__" />
    <meta property="og:title" content="Accueil" />
    <meta property="og:description" content="Partage de l'accueil" />
    <meta property="og:url" content="__SITE_URL__" />
    <meta name="twitter:title" content="Accueil" />
    <meta name="twitter:description" content="Twitter de l'accueil" />
  </head><body><div id="root"></div></body></html>`

const SITE = 'https://exemple.fr'

describe('métadonnées de partage des pages secondaires', () => {
  it('reprennent le titre, la description et l’adresse de la page', () => {
    const page = assemblerPage(
      GABARIT,
      '<title>CGU — Serveur</title><meta name="description" content="Conditions d&#x27;utilisation"/><link rel="canonical" href="https://exemple.fr/cgu"/><meta name="robots" content="noindex, follow"/><main>CGU</main>',
      SITE,
      {},
    )
    expect(page).toContain('<meta property="og:title" content="CGU — Serveur" />')
    expect(page).toContain('<meta name="twitter:title" content="CGU — Serveur" />')
    expect(page).toContain('<meta property="og:description" content="Conditions d&#x27;utilisation" />')
    expect(page).toContain('<meta name="twitter:description" content="Conditions d&#x27;utilisation" />')
    expect(page).toContain('<meta property="og:url" content="https://exemple.fr/cgu" />')
    expect(page.match(/rel="canonical"/g)).toHaveLength(1)
    expect(page).toContain('<html lang="fr">')
  })

  it('une page 404 (noindex, sans adresse canonique) ne pointe plus vers l’accueil', () => {
    const page = assemblerPage(GABARIT, '<title>404 — Serveur</title><meta name="robots" content="noindex"/><main>404</main>', SITE, {})
    expect(page).not.toContain('rel="canonical"')
    expect(page).toContain('<meta property="og:title" content="404 — Serveur" />')
  })

  it('l’accueil, qui déclare son propre partage, n’est pas modifié', () => {
    const page = assemblerPage(
      GABARIT,
      '<title>Accueil rendu</title><meta property="og:title" content="Partage rendu"/><link rel="canonical" href="https://exemple.fr"/><main>x</main>',
      SITE,
      {},
    )
    expect(page).toContain('<meta property="og:title" content="Partage rendu"/>')
    expect(page).toContain('<meta name="twitter:title" content="Accueil" />')
    expect(page).toContain('<meta property="og:url" content="https://exemple.fr" />')
  })
})

describe('sitemap', () => {
  let db: Db
  let fermer: () => Promise<void>
  beforeAll(async () => {
    ;({ db, fermer } = await creerBaseTest())
  })
  afterAll(async () => fermer())

  it('sans publication : accueil et règlement, sans date inventée', async () => {
    const xml = sitemapXml(SITE, await entreesSitemap(db))
    expect(xml).toContain('<loc>https://exemple.fr/</loc>')
    expect(xml).toContain('<loc>https://exemple.fr/reglement</loc>')
    expect(xml).not.toContain('<lastmod>')
  })

  it('dates réelles de publication et pages publiées du règlement seulement', async () => {
    await db.contentSection.create({ data: { key: 'hero', published: {}, publishedAt: new Date('2026-11-20T10:00:00Z') } })
    const cat = await db.regulationCategory.create({ data: { slug: 'general', title: 'Général' } })
    await db.regulationPage.create({ data: { categoryId: cat.id, slug: 'bases', title: 'Bases', content: {}, published: true } })
    await db.regulationPage.create({ data: { categoryId: cat.id, slug: 'brouillon', title: 'Brouillon', content: {}, published: false } })
    const entrees = await entreesSitemap(db)
    expect(entrees[0]).toMatchObject({ path: '/', lastmod: '2026-11-20' })
    expect(entrees[1].lastmod).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(entrees.map((e) => e.path)).toEqual(['/', '/reglement', '/reglement/general/bases'])
    expect(sitemapXml(SITE, entrees)).toContain('<loc>https://exemple.fr/reglement/general/bases</loc>')
  })
})
