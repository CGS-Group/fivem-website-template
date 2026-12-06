// Recherche plein texte du règlement, en mémoire (SQLite n'a pas l'équivalent
// de tsvector de PostgreSQL ; un règlement compte quelques dizaines de pages).
// Même forme de réponse que l'ancien CMS : `headline` contient les termes
// trouvés entourés de <b>…</b> (le site les affiche comme du texte).
import { texteBrut } from './sanitize.ts'

export interface PageIndexable {
  id: string
  title: string
  excerpt: string | null
  slug: string
  content: unknown
  category: { slug: string; title: string }
}

export interface Resultat {
  id: string
  title: string
  excerpt: string | null
  categorySlug: string
  categoryTitle: string
  slug: string
  headline: string
  rank: number
}

/** Minuscules sans accents. */
function normaliser(texte: string): string {
  return texte.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

export function termes(requete: string): string[] {
  return [...new Set(normaliser(requete).split(/[^\p{L}\p{N}]+/u).filter((t) => t.length >= 2))].slice(0, 10)
}

function occurrences(meule: string, aiguille: string): number {
  let n = 0
  for (let i = meule.indexOf(aiguille); i !== -1; i = meule.indexOf(aiguille, i + aiguille.length)) n++
  return n
}

const MOTS_EXTRAIT = 22

/** Extrait d'environ 22 mots autour du premier terme trouvé, termes en <b>. */
export function extrait(texte: string, liste: string[]): string {
  const mots = texte.split(/\s+/).filter(Boolean)
  const motsNorm = mots.map(normaliser)
  const contient = (i: number) => liste.some((t) => motsNorm[i]!.includes(t))
  const premier = Math.max(0, motsNorm.findIndex((_, i) => contient(i)))
  const debut = Math.max(0, Math.min(premier - 5, mots.length - MOTS_EXTRAIT))
  return mots
    .slice(debut, debut + MOTS_EXTRAIT)
    .map((mot, i) => (contient(debut + i) ? `<b>${mot}</b>` : mot))
    .join(' ')
}

interface PagePreparee {
  titre: string
  resume: string
  corpsBrut: string
  corps: string
}

/**
 * Textes normalisés de chaque page, calculés une fois par corpus (le corpus
 * est mis en cache 60 s, cf. cache.ts) et non à chaque recherche : une
 * rafale de recherches ne refait pas ce travail.
 */
const preparations = new WeakMap<PageIndexable[], PagePreparee[]>()

function preparer(pages: PageIndexable[]): PagePreparee[] {
  let prep = preparations.get(pages)
  if (!prep) {
    prep = pages.map((p) => {
      const corpsBrut = texteBrut(p.content).replace(/\s+/g, ' ').trim()
      return { titre: normaliser(p.title), resume: normaliser(p.excerpt ?? ''), corpsBrut, corps: normaliser(corpsBrut) }
    })
    preparations.set(pages, prep)
  }
  return prep
}

/** Pages contenant tous les termes, classées (titre > résumé > contenu). */
export function rechercher(pages: PageIndexable[], requete: string, limite: number): Resultat[] {
  const liste = termes(requete)
  if (liste.length === 0) return []
  const resultats: Resultat[] = []
  const prep = preparer(pages)
  for (const [i, p] of pages.entries()) {
    const { titre, resume, corpsBrut, corps } = prep[i]!
    let rang = 0
    let tous = true
    for (const t of liste) {
      const score = occurrences(titre, t) * 3 + occurrences(resume, t) * 2 + occurrences(corps, t)
      if (score === 0) {
        tous = false
        break
      }
      rang += score
    }
    if (!tous) continue
    resultats.push({
      id: p.id,
      title: p.title,
      excerpt: p.excerpt,
      categorySlug: p.category.slug,
      categoryTitle: p.category.title,
      slug: p.slug,
      headline: extrait(`${p.excerpt ?? ''} ${corpsBrut}`, liste),
      rank: rang,
    })
  }
  return resultats.sort((a, b) => b.rank - a.rank).slice(0, limite)
}
