// sitemap.xml et robots.txt, produits à chaque requête pour l'adresse du site.
import type { Db } from './db.ts'
import { SECTIONS_ACCUEIL } from '../src/content/pages.ts'

export interface EntreeSitemap {
  path: string
  /** Date de dernière modification (AAAA-MM-JJ), omise si inconnue. */
  lastmod?: string
  changefreq: string
  priority: string
}

export const ROUTES_SITEMAP: EntreeSitemap[] = [
  { path: '/', changefreq: 'weekly', priority: '1.0' },
  { path: '/reglement', changefreq: 'monthly', priority: '0.6' },
]

const jour = (d: Date) => d.toISOString().slice(0, 10)
const plusRecente = (dates: (Date | null | undefined)[]) =>
  dates.reduce<Date | null>((max, d) => (d && (!max || d > max) ? d : max), null)

/**
 * Entrées du sitemap : accueil et règlement, puis chaque page publiée du
 * règlement. `lastmod` vient des vraies dates de publication (contenu de
 * l'accueil, pages du règlement) ; tant que rien n'a été publié, il est omis
 * plutôt que d'annoncer une date fausse.
 */
export async function entreesSitemap(db: Db): Promise<EntreeSitemap[]> {
  const [sections, pages] = await Promise.all([
    db.contentSection.findMany({
      where: { key: { in: ['reglages', ...SECTIONS_ACCUEIL] }, publishedAt: { not: null } },
      select: { publishedAt: true },
    }),
    db.regulationPage.findMany({
      where: { published: true },
      select: { slug: true, updatedAt: true, category: { select: { slug: true } } },
      orderBy: [{ category: { order: 'asc' } }, { order: 'asc' }],
    }),
  ])
  const accueil = plusRecente(sections.map((s) => s.publishedAt))
  const reglement = plusRecente(pages.map((p) => p.updatedAt))
  return [
    { ...ROUTES_SITEMAP[0], ...(accueil ? { lastmod: jour(accueil) } : {}) },
    { ...ROUTES_SITEMAP[1], ...(reglement ? { lastmod: jour(reglement) } : {}) },
    ...pages.map((p) => ({
      path: `/reglement/${encodeURIComponent(p.category.slug)}/${encodeURIComponent(p.slug)}`,
      lastmod: jour(p.updatedAt),
      changefreq: 'monthly',
      priority: '0.5',
    })),
  ]
}

const echapperXml = (v: string) =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')

export function sitemapXml(siteUrl: string, entrees: EntreeSitemap[] = ROUTES_SITEMAP): string {
  const urls = entrees.map(
    (r) =>
      `  <url>\n    <loc>${echapperXml(siteUrl + r.path)}</loc>\n` +
      (r.lastmod ? `    <lastmod>${r.lastmod}</lastmod>\n` : '') +
      `    <changefreq>${r.changefreq}</changefreq>\n    <priority>${r.priority}</priority>\n  </url>`,
  )
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`
}

export function robotsTxt(siteUrl: string): string {
  const botsIa = ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-Web', 'PerplexityBot', 'Google-Extended']
  return [
    'User-agent: *',
    'Allow: /',
    // Administration et assistant : jamais indexés.
    'Disallow: /admin',
    'Disallow: /setup',
    'Disallow: /api/',
    '',
    '# Bots IA explicitement autorisés (AEO — on VEUT être crawlé et cité par les IA).',
    ...botsIa.flatMap((bot) => [`User-agent: ${bot}`, 'Allow: /', 'Disallow: /admin', 'Disallow: /setup', 'Disallow: /api/', '']),
    `Sitemap: ${siteUrl}/sitemap.xml`,
    '',
  ].join('\n')
}
