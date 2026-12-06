// Rendu serveur des pages du site (src/entry-server.tsx) avec un cache
// mémoire de 60 s par adresse, borné. Les pages en erreur (404…) ont leur
// propre cache, plus petit : une rafale d'adresses inexistantes ne peut pas
// évincer les vraies pages (cf. server/securite.test.ts, S4). `purgerCacheSsr()` vide le cache : à appeler
// après chaque publication de contenu pour une mise à jour immédiate.
import { assemblerPage, type ComplementsTete } from './html.ts'
import { log } from './log.ts'
import type { AppData } from '../src/app-data.ts'

export type RenduReact = (url: string, donnees: AppData) => Promise<{ html: string; status: number }>

export interface SourcesRendu {
  /** Gabarit HTML (index.html construit, ou transformé par Vite en dev). */
  gabarit: (url: string) => Promise<string>
  /** Fonction `render` de src/entry-server.tsx. */
  rendu: () => Promise<RenduReact>
  /** Feuilles de style de l'administration (build : manifeste de Vite ; dev : Vite les injecte). */
  cssAdmin?: readonly string[]
  /** `urlImage` de src/content/images.ts (passe par Vite) ; absent en test. */
  urlImage?: () => Promise<(valeur: string) => string>
}

export interface PageRendue {
  html: string
  status: number
}

export const DUREE_CACHE_MS = 60_000
const TAILLE_MAX_CACHE = 500
const TAILLE_MAX_CACHE_ERREURS = 100

type Cache = Map<string, { page: PageRendue; expire: number }>
/** Pages rendues avec le statut 200. */
const cache: Cache = new Map()
/** Autres statuts (404 surtout) : séparés et plus petits. */
const cacheErreurs: Cache = new Map()

/** Vide le cache du rendu serveur (toutes les pages). */
export function purgerCacheSsr(): void {
  cache.clear()
  cacheErreurs.clear()
}

/** Nombre d'entrées en cache (tests, diagnostic). */
export function tailleCacheSsr(): number {
  return cache.size + cacheErreurs.size
}

function lire(c: Cache, cle: string, maintenant: number): PageRendue | null {
  const entree = c.get(cle)
  if (entree && entree.expire > maintenant) return entree.page
  if (entree) c.delete(cle)
  return null
}

function ranger(c: Cache, taille: number, cle: string, page: PageRendue, maintenant: number): void {
  if (c.size >= taille) {
    // Éviction de la plus ancienne entrée (ordre d'insertion de Map).
    const plusAncienne = c.keys().next().value
    if (plusAncienne !== undefined) c.delete(plusAncienne)
  }
  c.set(cle, { page, expire: maintenant + DUREE_CACHE_MS })
}

export interface OptionsRendu {
  /** Clé de cache ; absente = pas de cache (pages personnalisées : /admin, /setup). */
  cleCache?: string
  maintenant?: number
  /** Compléments de la tête (données structurées, icône, feuilles de style). */
  tete?: ComplementsTete
}

/**
 * Rend une page. En cas d'erreur du rendu React, renvoie le gabarit avec une
 * racine vide (le navigateur fait alors le rendu) et le statut 500.
 */
export async function rendrePage(
  sources: SourcesRendu,
  url: string,
  donnees: AppData,
  { cleCache, maintenant = Date.now(), tete }: OptionsRendu = {},
): Promise<PageRendue> {
  if (cleCache) {
    const enCache = lire(cache, cleCache, maintenant) ?? lire(cacheErreurs, cleCache, maintenant)
    if (enCache) return enCache
  }

  const gabarit = await sources.gabarit(url)
  let page: PageRendue
  try {
    const render = await sources.rendu()
    const { html, status } = await render(url, donnees)
    page = { html: assemblerPage(gabarit, html, donnees.site.siteUrl, donnees, tete), status }
  } catch (err) {
    log.error(`Rendu serveur impossible pour ${url}`, err)
    return { html: assemblerPage(gabarit, null, donnees.site.siteUrl, donnees, tete), status: 500 }
  }

  if (cleCache) {
    if (page.status === 200) ranger(cache, TAILLE_MAX_CACHE, cleCache, page, maintenant)
    else ranger(cacheErreurs, TAILLE_MAX_CACHE_ERREURS, cleCache, page, maintenant)
  }
  return page
}
