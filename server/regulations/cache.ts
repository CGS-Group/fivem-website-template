// Caches mémoire du règlement public (sommaire pour précédent/suivant, corpus
// de recherche), 60 s, vidés à chaque écriture de l'administration.
import type { Db } from '../db.ts'
import type { PageIndexable } from './search.ts'

const DUREE_MS = 60_000

type EntreeSommaire = { categorySlug: string; slug: string; title: string }
let sommaire: { a: number; entrees: EntreeSommaire[] } | null = null
let corpus: { a: number; pages: PageIndexable[] } | null = null

export function purgerCachesReglement(): void {
  sommaire = null
  corpus = null
}

/** Pages publiées dans l'ordre global du règlement. */
export async function lireSommaire(db: Db, maintenant = Date.now()): Promise<EntreeSommaire[]> {
  if (sommaire && maintenant - sommaire.a < DUREE_MS) return sommaire.entrees
  const pages = await db.regulationPage.findMany({
    where: { published: true },
    orderBy: [{ category: { order: 'asc' } }, { category: { createdAt: 'asc' } }, { order: 'asc' }, { createdAt: 'asc' }],
    select: { slug: true, title: true, category: { select: { slug: true } } },
  })
  const entrees = pages.map((p) => ({ categorySlug: p.category.slug, slug: p.slug, title: p.title }))
  sommaire = { a: maintenant, entrees }
  return entrees
}

export async function lireCorpus(db: Db, maintenant = Date.now()): Promise<PageIndexable[]> {
  if (corpus && maintenant - corpus.a < DUREE_MS) return corpus.pages
  const pages = await db.regulationPage.findMany({
    where: { published: true },
    select: {
      id: true,
      title: true,
      excerpt: true,
      slug: true,
      content: true,
      category: { select: { slug: true, title: true } },
    },
  })
  corpus = { a: maintenant, pages }
  return pages
}
