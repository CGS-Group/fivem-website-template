import { useEffect, useMemo, useState } from 'react'
import { Link, useParams, useNavigate } from 'react-router'
import { ArrowLeft, ArrowRight, BookOpen, ChevronRight, Menu as MenuIcon, X, Search } from '../components/icons'
import Footer from '../components/Footer'
import { RegulationContent, extractHeadings } from '../lib/regulationRenderer'
import { useSiteUrl } from '../config'
import { useReglages } from '../content/contexte'


type TreePage = { id: string; slug: string; title: string; excerpt: string | null; updatedAt: string }
type TreeCategory = { id: string; slug: string; title: string; icon: string | null; pages: TreePage[] }
type Tree = { categories: TreeCategory[] }

type FullPage = {
  id: string
  slug: string
  title: string
  excerpt: string | null
  content: unknown
  updatedAt: string
  updatedBy: { displayName: string | null; image: string | null } | null
}
type PageResponse = {
  category: { slug: string; title: string }
  page: FullPage
  prev: { title: string; categorySlug: string; slug: string } | null
  next: { title: string; categorySlug: string; slug: string } | null
}

type SearchHit = {
  id: string
  title: string
  excerpt: string | null
  categorySlug: string
  categoryTitle: string
  slug: string
  headline: string
}

export default function Reglement() {
  const { category, page } = useParams<{ category?: string; page?: string }>()
  const navigate = useNavigate()
  const siteUrl = useSiteUrl()
  const reglages = useReglages()
  const [tree, setTree] = useState<Tree | null>(null)
  const [treeError, setTreeError] = useState<string | null>(null)
  const [pageData, setPageData] = useState<PageResponse | null>(null)
  const [pageLoading, setPageLoading] = useState(false)
  const [pageError, setPageError] = useState<string | null>(null)
  const [sidebarOpen, setSidebarOpen] = useState(false)

  // 1. Charge l'arbre une fois.
  useEffect(() => {
    fetch(`/api/public/regulations`)
      .then((r) => r.json())
      .then((d: Tree) => setTree(d))
      .catch(() => setTreeError("Impossible de charger le règlement pour le moment."))
  }, [])

  // 2. Redirige vers la première page si pas de slug.
  useEffect(() => {
    if (!tree || category || page) return
    const first = tree.categories[0]?.pages[0]
    const firstCat = tree.categories[0]
    if (first && firstCat) {
      navigate(`/reglement/${firstCat.slug}/${first.slug}`, { replace: true })
    }
  }, [tree, category, page, navigate])

  // 3. Charge le contenu de la page courante.
  useEffect(() => {
    if (!category || !page) {
      setPageData(null)
      return
    }
    setPageLoading(true)
    setPageError(null)
    fetch(`/api/public/regulations/${category}/${page}`)
      .then(async (r) => {
        if (!r.ok) throw new Error('not found')
        return (await r.json()) as PageResponse
      })
      .then((d) => {
        setPageData(d)
        // Scroll to top on page change ; hash scroll handled below.
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })
      })
      .catch(() => setPageError("Cette page n'existe pas ou n'est plus disponible."))
      .finally(() => setPageLoading(false))
  }, [category, page])

  // 4. Ferme la sidebar mobile quand on change de page.
  useEffect(() => {
    setSidebarOpen(false)
  }, [category, page])

  const headings = useMemo(
    () => (pageData?.page.content ? extractHeadings(pageData.page.content) : []),
    [pageData],
  )

  const seoTitle = pageData
    ? `${pageData.page.title} — Règlement ${reglages.nom}`
    : `Règlement — ${reglages.nom}`
  const seoDesc = pageData?.page.excerpt ?? reglages.seo.descriptionReglement

  return (
    <div className="min-h-screen bg-dark-bg text-white">
      <>
        <title>{seoTitle}</title>
        <meta name="description" content={seoDesc} />
        <link
          rel="canonical"
          href={`${siteUrl}/reglement${
            category && page ? `/${category}/${page}` : ''
          }`}
        />
        <meta name="theme-color" content="#0A0A0B" />
      </>

      {/* Header */}
      <header className="fixed top-0 left-0 right-0 z-50 bg-dark-bg/80 backdrop-blur-md border-b border-white/5">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6">
          <Link
            to="/"
            aria-label="Retour à l'accueil"
            className="flex items-center gap-2 text-white/50 hover:text-white transition-colors text-sm font-dm"
          >
            <ArrowLeft size={16} />
            <span className="hidden sm:inline">Retour à l'accueil</span>
          </Link>
          <div className="flex items-center gap-2 text-white/80">
            <BookOpen size={18} className="text-orange-400" />
            <span className="font-bebas tracking-wide text-lg">Règlement</span>
          </div>
          <div className="flex-1" />
          <button
            onClick={() => setSidebarOpen((v) => !v)}
            className="lg:hidden rounded-md border border-white/10 p-2 text-white/70 hover:bg-white/5"
            aria-label="Menu"
          >
            {sidebarOpen ? <X size={18} /> : <MenuIcon size={18} />}
          </button>
        </div>
      </header>

      <div className="mx-auto flex max-w-7xl gap-6 px-4 pb-20 pt-20 sm:px-6 lg:pt-24">
        {/* Sidebar */}
        <aside
          className={`fixed inset-x-0 top-16 bottom-0 z-40 overflow-y-auto border-r border-white/5 bg-dark-bg/95 px-4 py-6 backdrop-blur-sm transition-transform lg:sticky lg:top-24 lg:bottom-auto lg:max-h-[calc(100vh-6rem)] lg:w-64 lg:shrink-0 lg:translate-x-0 lg:bg-transparent lg:backdrop-blur-0 ${
            sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
          }`}
        >
          <RegulationSidebar tree={tree} error={treeError} activeCategory={category} activePage={page} />
        </aside>

        {/* Content */}
        <main id="contenu" className="min-w-0 flex-1">
          {pageError ? (
            <div className="rounded-lg border border-white/10 bg-white/5 p-6 text-white/60">
              {pageError}
            </div>
          ) : pageLoading ? (
            <ContentSkeleton />
          ) : pageData ? (
            <article>
              <Breadcrumbs categoryTitle={pageData.category.title} pageTitle={pageData.page.title} />
              <h1 className="font-bebas text-4xl md:text-5xl tracking-wide text-white">
                {pageData.page.title}
              </h1>
              <div className="mt-2 h-0.5 w-12 bg-crimson" />
              {pageData.page.excerpt ? (
                <p className="mt-4 text-lg text-white/70">{pageData.page.excerpt}</p>
              ) : null}
              <div className="mt-8">
                <RegulationContent doc={pageData.page.content} />
              </div>

              <UpdatedBy
                updatedAt={pageData.page.updatedAt}
                updatedBy={pageData.page.updatedBy}
              />

              <PrevNext prev={pageData.prev} next={pageData.next} />
            </article>
          ) : (
            <ContentSkeleton />
          )}
        </main>

        {/* TOC */}
        <aside className="hidden xl:block xl:sticky xl:top-24 xl:max-h-[calc(100vh-6rem)] xl:w-56 xl:shrink-0 xl:overflow-y-auto">
          <TableOfContents headings={headings} />
        </aside>
      </div>

      <Footer />
    </div>
  )
}

// ─── Sidebar (arbre + recherche) ──────────────────────────────────────────────

function RegulationSidebar({
  tree,
  error,
  activeCategory,
  activePage,
}: {
  tree: Tree | null
  error: string | null
  activeCategory?: string
  activePage?: string
}) {
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<SearchHit[] | null>(null)
  const [searching, setSearching] = useState(false)

  useEffect(() => {
    if (query.trim().length < 2) {
      setHits(null)
      return
    }
    const id = setTimeout(() => {
      setSearching(true)
      fetch(`/api/public/regulations/search?q=${encodeURIComponent(query.trim())}`)
        .then((r) => r.json())
        .then((d) => setHits(d.hits ?? []))
        .catch(() => setHits([]))
        .finally(() => setSearching(false))
    }, 220)
    return () => clearTimeout(id)
  }, [query])

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Rechercher…"
          className="w-full rounded-md border border-white/10 bg-white/5 py-2 pl-9 pr-3 text-sm text-white placeholder:text-white/30 focus:border-orange-500/60 focus:outline-hidden"
        />
      </div>

      {hits !== null ? (
        <SearchResults hits={hits} loading={searching} />
      ) : error ? (
        <p className="text-sm text-white/40">{error}</p>
      ) : !tree ? (
        <p className="text-sm text-white/30">Chargement…</p>
      ) : (
        <nav className="space-y-5">
          {tree.categories.map((cat) => (
            <div key={cat.id}>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-white/40">{cat.title}</p>
              <ul className="space-y-1">
                {cat.pages.map((p) => {
                  const active = activeCategory === cat.slug && activePage === p.slug
                  return (
                    <li key={p.id}>
                      <Link
                        to={`/reglement/${cat.slug}/${p.slug}`}
                        className={`block rounded px-3 py-1.5 text-sm transition ${
                          active
                            ? 'bg-orange-500/15 text-orange-300'
                            : 'text-white/70 hover:bg-white/5 hover:text-white'
                        }`}
                      >
                        {p.title}
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </nav>
      )}
    </div>
  )
}

/**
 * Parse un headline ts_headline (`texte <b>match</b> texte`) en nœuds React.
 * - Les balises `<b>` (et SEULEMENT elles) sont reconnues comme highlight.
 * - Tout autre `<` du texte source est rendu comme texte littéral via React,
 *   ce qui neutralise les tentatives d'injection HTML stockée en amont.
 */
function renderHeadline(headline: string): React.ReactNode {
  const parts = headline.split(/(<b>|<\/b>)/g)
  let inMark = false
  return parts.map((part, i) => {
    if (part === '<b>') { inMark = true; return null }
    if (part === '</b>') { inMark = false; return null }
    return inMark ? (
      <span key={i} className="text-orange-300">{part}</span>
    ) : (
      <span key={i}>{part}</span>
    )
  })
}

function SearchResults({ hits, loading }: { hits: SearchHit[]; loading: boolean }) {
  if (loading) return <p className="text-sm text-white/40">Recherche…</p>
  if (hits.length === 0)
    return <p className="text-sm text-white/40">Aucun résultat.</p>
  return (
    <ul className="space-y-2">
      {hits.map((h) => (
        <li key={h.id}>
          <Link
            to={`/reglement/${h.categorySlug}/${h.slug}`}
            className="block rounded-sm border border-white/5 bg-white/5 p-3 hover:border-orange-500/40"
          >
            <p className="text-xs uppercase tracking-wider text-white/40">{h.categoryTitle}</p>
            <p className="mt-1 font-medium text-white">{h.title}</p>
            {/* SÉCURITÉ — ts_headline NE PROTÈGE PAS contre les `<` / `>` du
                texte source. On parse le pseudo-HTML (<b>…</b>) et rend chaque
                segment via React (auto-escape) pour éviter un XSS stocké via
                une page règlement éditée par un admin malveillant. */}
            <p className="mt-1 text-xs text-white/60">
              {renderHeadline(h.headline)}
            </p>
          </Link>
        </li>
      ))}
    </ul>
  )
}

// ─── TOC ──────────────────────────────────────────────────────────────────────

function TableOfContents({ headings }: { headings: { id: string; text: string; level: 2 | 3 }[] }) {
  const [active, setActive] = useState<string | null>(null)

  useEffect(() => {
    if (headings.length === 0) return
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
        if (visible[0]) setActive(visible[0].target.id)
      },
      { rootMargin: '-100px 0px -60% 0px', threshold: [0, 1] },
    )
    for (const h of headings) {
      const el = document.getElementById(h.id)
      if (el) observer.observe(el)
    }
    return () => observer.disconnect()
  }, [headings])

  if (headings.length === 0) return null

  return (
    <div>
      <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-white/40">Sur cette page</p>
      <ul className="space-y-1.5 border-l border-white/10 pl-3">
        {headings.map((h) => (
          <li key={h.id} className={h.level === 3 ? 'pl-3' : ''}>
            <a
              href={`#${h.id}`}
              className={`block text-sm transition ${
                active === h.id ? 'text-orange-300' : 'text-white/55 hover:text-white'
              }`}
            >
              {h.text}
            </a>
          </li>
        ))}
      </ul>
    </div>
  )
}

// ─── Bits ────────────────────────────────────────────────────────────────────

function Breadcrumbs({ categoryTitle, pageTitle }: { categoryTitle: string; pageTitle: string }) {
  return (
    <nav className="mb-4 flex flex-wrap items-center gap-1 text-sm text-white/40" aria-label="Fil d'Ariane">
      <Link to="/reglement" className="hover:text-white">
        Règlement
      </Link>
      <ChevronRight size={14} />
      <span>{categoryTitle}</span>
      <ChevronRight size={14} />
      <span className="text-white/80">{pageTitle}</span>
    </nav>
  )
}

function UpdatedBy({
  updatedAt,
  updatedBy,
}: {
  updatedAt: string
  updatedBy: { displayName: string | null; image: string | null } | null
}) {
  const formatted = new Date(updatedAt).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
  return (
    <p className="mt-10 text-xs text-white/40">
      Dernière modification le {formatted}
      {updatedBy?.displayName ? ` par ${updatedBy.displayName}` : ''}.
    </p>
  )
}

function PrevNext({
  prev,
  next,
}: {
  prev: { title: string; categorySlug: string; slug: string } | null
  next: { title: string; categorySlug: string; slug: string } | null
}) {
  if (!prev && !next) return null
  return (
    <nav className="mt-12 grid gap-3 border-t border-white/10 pt-6 sm:grid-cols-2">
      {prev ? (
        <Link
          to={`/reglement/${prev.categorySlug}/${prev.slug}`}
          className="group rounded-lg border border-white/10 bg-white/5 p-4 hover:border-orange-500/40"
        >
          <p className="flex items-center gap-1 text-xs uppercase tracking-wider text-white/40">
            <ArrowLeft size={12} /> Précédent
          </p>
          <p className="mt-1 font-medium text-white group-hover:text-orange-300">{prev.title}</p>
        </Link>
      ) : (
        <span />
      )}
      {next ? (
        <Link
          to={`/reglement/${next.categorySlug}/${next.slug}`}
          className="group rounded-lg border border-white/10 bg-white/5 p-4 text-right hover:border-orange-500/40"
        >
          <p className="flex items-center justify-end gap-1 text-xs uppercase tracking-wider text-white/40">
            Suivant <ArrowRight size={12} />
          </p>
          <p className="mt-1 font-medium text-white group-hover:text-orange-300">{next.title}</p>
        </Link>
      ) : null}
    </nav>
  )
}

function ContentSkeleton() {
  return (
    <div className="animate-pulse space-y-4">
      <div className="h-10 w-2/3 rounded-sm bg-white/10" />
      <div className="h-4 w-1/2 rounded-sm bg-white/5" />
      <div className="space-y-3">
        <div className="h-4 rounded-sm bg-white/5" />
        <div className="h-4 rounded-sm bg-white/5" />
        <div className="h-4 w-5/6 rounded-sm bg-white/5" />
      </div>
    </div>
  )
}
