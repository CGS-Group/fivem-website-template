// Données structurées (JSON-LD) produites à partir du contenu publié : jeu,
// organisation et site sur toutes les pages, FAQPage sur l'accueil (le
// balisage reflète exactement les questions visibles).
import type { Contenus } from '../src/content/schemas.ts'
import { jsonPourScript } from './html.ts'

const absolue = (siteUrl: string, chemin: string) => (chemin.startsWith('/') ? `${siteUrl}${chemin}` : chemin)

export function donneesStructurees(
  siteUrl: string,
  contenus: Contenus,
  chemin: string,
  urlImage: (valeur: string) => string,
): string {
  const { reglages, faq } = contenus
  const { seo } = reglages
  const graphe = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'VideoGame',
        '@id': `${siteUrl}/#game`,
        name: seo.titre,
        alternateName: reglages.nom,
        url: siteUrl,
        image: absolue(siteUrl, urlImage(seo.image)),
        description: seo.description,
        genre: seo.genres,
        gamePlatform: ['FiveM', 'GTA V', 'PC'],
        inLanguage: 'fr',
        applicationCategory: 'Game',
        playMode: 'MultiPlayer',
        publisher: { '@type': 'Organization', name: reglages.nom },
      },
      {
        '@type': 'Organization',
        '@id': `${siteUrl}/#org`,
        name: reglages.nom,
        url: siteUrl,
        logo: `${siteUrl}/android-chrome-512x512.png`,
        sameAs: [reglages.discord, ...reglages.reseaux.map((r) => r.url)],
      },
      {
        '@type': 'WebSite',
        '@id': `${siteUrl}/#website`,
        url: siteUrl,
        name: seo.nomSite,
        inLanguage: 'fr',
        publisher: { '@id': `${siteUrl}/#org` },
      },
    ],
  }
  const blocs = [graphe]
  if (chemin === '/' && faq.questions.length > 0) {
    blocs.push({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: faq.questions.map((q) => ({
        '@type': 'Question',
        name: q.question,
        acceptedAnswer: { '@type': 'Answer', text: q.reponse },
      })),
    } as never)
  }
  return blocs.map((b) => `<script type="application/ld+json">${jsonPourScript(b)}</script>`).join('\n    ')
}
