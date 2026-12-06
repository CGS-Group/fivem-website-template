import { afterEach, describe, expect, it } from 'vitest'
import { DUREE_CACHE_MS, purgerCacheSsr, rendrePage, tailleCacheSsr, type SourcesRendu } from './ssr.ts'
import { assemblerPage, jsonPourScript } from './html.ts'
import type { AppData } from '../src/app-data.ts'

const donnees = { site: { siteUrl: 'https://exemple.fr', fivemServerCode: 'abc123' } } as AppData

function sources(compteur: { n: number }, echoue = false): SourcesRendu {
  return {
    gabarit: async () =>
      '<html><head><meta name="viewport" content="x" /><title>Statique</title><link rel="canonical" href="__SITE_URL__" /></head><body><div id="root"></div></body></html>',
    rendu: async () => async (url) => {
      compteur.n++
      if (echoue) throw new Error('rendu cassé')
      return { html: `<title>Rendu ${compteur.n}</title><p>${url}</p>`, status: 200 }
    },
  }
}

afterEach(() => purgerCacheSsr())

describe('cache du rendu serveur', () => {
  it('sert la même page pendant 60 s puis la recalcule', async () => {
    const c = { n: 0 }
    const t0 = 1_000_000
    const a = await rendrePage(sources(c), '/', donnees, { cleCache: 'k', maintenant: t0 })
    const b = await rendrePage(sources(c), '/', donnees, { cleCache: 'k', maintenant: t0 + DUREE_CACHE_MS - 1 })
    expect(c.n).toBe(1)
    expect(b.html).toBe(a.html)
    await rendrePage(sources(c), '/', donnees, { cleCache: 'k', maintenant: t0 + DUREE_CACHE_MS + 1 })
    expect(c.n).toBe(2)
  })

  it('purgerCacheSsr force un nouveau rendu immédiat', async () => {
    const c = { n: 0 }
    await rendrePage(sources(c), '/', donnees, { cleCache: 'k' })
    await rendrePage(sources(c), '/cgu', donnees, { cleCache: 'k2' })
    expect(tailleCacheSsr()).toBe(2)
    purgerCacheSsr()
    expect(tailleCacheSsr()).toBe(0)
    const page = await rendrePage(sources(c), '/', donnees, { cleCache: 'k' })
    expect(c.n).toBe(3)
    expect(page.html).toContain('<title>Rendu 3</title>')
  })

  it('ne met pas en cache sans clé (pages personnalisées)', async () => {
    const c = { n: 0 }
    await rendrePage(sources(c), '/admin', donnees)
    await rendrePage(sources(c), '/admin', donnees)
    expect(c.n).toBe(2)
    expect(tailleCacheSsr()).toBe(0)
  })

  it('rendu en échec : gabarit à racine vide, statut 500, rien en cache', async () => {
    const page = await rendrePage(sources({ n: 0 }, true), '/', donnees, { cleCache: 'k' })
    expect(page.status).toBe(500)
    expect(page.html).toContain('<div id="root"></div>')
    expect(tailleCacheSsr()).toBe(0)
  })
})

describe('assemblage de la page', () => {
  it('remplace les balises de tête statiques par celles du rendu', () => {
    const page = assemblerPage(
      '<head><meta name="viewport" content="x" /><title>Statique</title><link rel="canonical" href="__SITE_URL__" /></head><div id="root"></div>',
      '<title>Page</title><link rel="canonical" href="https://exemple.fr/cgu"/><main>contenu</main>',
      'https://exemple.fr',
      donnees,
    )
    expect(page.match(/<title>/g)).toHaveLength(1)
    expect(page).toContain('<title>Page</title>')
    expect(page).toContain('<link rel="canonical" href="https://exemple.fr/cgu"/>')
    expect(page).toContain('<div id="root"><main>contenu</main></div><script type="application/json" id="app-data">')
  })

  it('les données de la page ne peuvent pas fermer le <script>', () => {
    const json = jsonPourScript({ nom: '</script><script>alert(1)</script>', sep: ' ' })
    expect(json).not.toContain('<')
    expect(json).not.toContain(' ')
    expect(JSON.parse(json)).toEqual({ nom: '</script><script>alert(1)</script>', sep: ' ' })
  })
})
