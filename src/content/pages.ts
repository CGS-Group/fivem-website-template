// Sections de contenu nécessaires à chaque page publique : le serveur les
// place dans les données de la page (les réglages y sont toujours).
import type { CleSection } from './contexte'

export const SECTIONS_ACCUEIL = [
  'navbar',
  'hero',
  'features',
  'lore',
  'legal-illegal',
  'activities',
  'gallery',
  'cta',
  'faq',
  'footer',
] as const satisfies readonly CleSection[]

export const PAGES_LEGALES = {
  '/cgu': 'cgu',
  '/mentions-legales': 'mentions-legales',
  '/confidentialite': 'confidentialite',
} as const satisfies Record<string, CleSection>

export function sectionsPourChemin(chemin: string): CleSection[] {
  if (chemin === '/') return [...SECTIONS_ACCUEIL]
  if (chemin in PAGES_LEGALES) return [PAGES_LEGALES[chemin as keyof typeof PAGES_LEGALES], 'footer']
  if (chemin === '/reglement' || chemin.startsWith('/reglement/')) return ['footer']
  return []
}
