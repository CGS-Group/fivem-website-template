// API publique du règlement, consommée par le site (/reglement). Mêmes formes
// de réponse que l'ancien CMS. Même origine que le site : aucun en-tête CORS.
import { Hono } from 'hono'
import type { Db } from '../db.ts'
import { HttpError, nonTrouve, validerOuEchouer, type AppEnv } from '../http.ts'
import type { LimiteurDebit } from '../rate-limit.ts'
import { ParamSlugs, RegulationSearchSchema } from '../regulations/schemas.ts'
import { lireCorpus, lireSommaire } from '../regulations/cache.ts'
import { rechercher } from '../regulations/search.ts'

const CACHE_PUBLIC = 'public, max-age=60, stale-while-revalidate=300'

export function routesReglementPublic(db: Db, limiteur: LimiteurDebit) {
  const app = new Hono<AppEnv>()

  /** Arbre public : catégories ayant au moins une page publiée, sans le contenu. */
  app.get('/', async (c) => {
    const categories = await db.regulationCategory.findMany({
      orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
      include: {
        pages: {
          where: { published: true },
          orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
          select: { id: true, slug: true, title: true, excerpt: true, updatedAt: true },
        },
      },
    })
    const filtrees = categories
      .filter((cat) => cat.pages.length > 0)
      .map((cat) => ({ id: cat.id, slug: cat.slug, title: cat.title, icon: cat.icon, pages: cat.pages }))
    c.header('Cache-Control', CACHE_PUBLIC)
    return c.json({ categories: filtrees })
  })

  /** Recherche plein texte (limitée à 30 requêtes par minute et par adresse). */
  app.get('/search', async (c) => {
    const attente = limiteur.consommer(`recherche:${c.var.clientIp}`, 30, 60)
    if (attente) throw new HttpError(429, `Trop de recherches, réessayez dans ${attente} s`, 'rate_limited')
    const params = validerOuEchouer(RegulationSearchSchema, {
      q: c.req.query('q') ?? '',
      limit: c.req.query('limit'),
    })
    const hits = rechercher(await lireCorpus(db), params.q, params.limit)
    c.header('Cache-Control', 'public, max-age=30, stale-while-revalidate=120')
    return c.json({ hits })
  })

  /** Page publiée complète, avec précédent/suivant dans l'ordre global. */
  app.get('/:category/:page', async (c) => {
    const parsed = ParamSlugs.safeParse(c.req.param())
    if (!parsed.success) throw nonTrouve('Page introuvable')
    const { category: categorySlug, page: pageSlug } = parsed.data

    const category = await db.regulationCategory.findUnique({
      where: { slug: categorySlug },
      select: { id: true, slug: true, title: true },
    })
    if (!category) throw nonTrouve('Catégorie introuvable')

    const page = await db.regulationPage.findFirst({
      where: { categoryId: category.id, slug: pageSlug, published: true },
      select: {
        id: true,
        slug: true,
        title: true,
        excerpt: true,
        content: true,
        order: true,
        updatedAt: true,
        updatedBy: { select: { name: true, image: true } },
      },
    })
    if (!page) throw nonTrouve('Page introuvable')

    const sommaire = await lireSommaire(db)
    const i = sommaire.findIndex((p) => p.slug === page.slug && p.categorySlug === category.slug)
    const voisin = (j: number) => {
      const p = sommaire[j]
      return p ? { title: p.title, categorySlug: p.categorySlug, slug: p.slug } : null
    }
    const { updatedBy, ...reste } = page
    c.header('Cache-Control', CACHE_PUBLIC)
    return c.json({
      category: { id: category.id, slug: category.slug, title: category.title },
      page: { ...reste, updatedBy: updatedBy ? { displayName: updatedBy.name, image: updatedBy.image } : null },
      prev: i > 0 ? voisin(i - 1) : null,
      next: i >= 0 ? voisin(i + 1) : null,
    })
  })

  return app
}
