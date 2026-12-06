// Plan de l'administration : sections éditables, pages et outils, avec le
// rôle minimum de chacun (le serveur vérifie de toute façon chaque route).
import {
  BookOpen,
  FileText,
  GalleryHorizontalEnd,
  HelpCircle,
  Images,
  LayoutDashboard,
  LayoutGrid,
  Megaphone,
  Navigation,
  PanelBottom,
  ScrollText,
  Settings,
  Sparkles,
  Swords,
  UsersRound,
  Drama,
  type LucideIcon,
} from 'lucide-react'
import { champs, SCHEMAS, type CleContenu } from '../content/schemas'
import type { Role } from './types'

export const RANG: Record<Role, number> = { USER: 0, EDITOR: 1, ADMIN: 2, OWNER: 3 }
export const aLeRole = (role: Role, minimum: Role) => RANG[role] >= RANG[minimum]

export const libelleSection = (cle: CleContenu) => champs.get(SCHEMAS[cle])?.label ?? cle

export const ICONES_SECTIONS: Record<CleContenu, LucideIcon> = {
  reglages: Settings,
  navbar: Navigation,
  hero: Sparkles,
  features: LayoutGrid,
  lore: BookOpen,
  'legal-illegal': Drama,
  activities: Swords,
  gallery: GalleryHorizontalEnd,
  cta: Megaphone,
  faq: HelpCircle,
  footer: PanelBottom,
  cgu: FileText,
  'mentions-legales': FileText,
  confidentialite: FileText,
}

/** Sections de la page d'accueil, dans l'ordre d'affichage. */
export const SECTIONS_SITE: CleContenu[] = ['navbar', 'hero', 'features', 'lore', 'legal-illegal', 'activities', 'gallery', 'cta', 'faq', 'footer']
export const PAGES_LEGALES: CleContenu[] = ['cgu', 'mentions-legales', 'confidentialite']

/** Chemin public où voir une section. */
export const CHEMIN_PUBLIC: Partial<Record<CleContenu, string>> = {
  cgu: '/cgu',
  'mentions-legales': '/mentions-legales',
  confidentialite: '/confidentialite',
}

export const cheminEdition = (cle: CleContenu) => (cle === 'reglages' ? '/admin/reglages' : `/admin/contenu/${cle}`)

export interface LienNav {
  href: string
  label: string
  icone: LucideIcon
  role: Role
}

export interface GroupeNav {
  titre: string
  liens: LienNav[]
}

export const NAVIGATION: GroupeNav[] = [
  {
    titre: 'Général',
    liens: [
      { href: '/admin', label: 'Tableau de bord', icone: LayoutDashboard, role: 'EDITOR' },
      { href: '/admin/reglages', label: 'Réglages du site', icone: Settings, role: 'ADMIN' },
    ],
  },
  {
    titre: "Page d'accueil",
    liens: SECTIONS_SITE.map((cle) => ({ href: cheminEdition(cle), label: libelleSection(cle), icone: ICONES_SECTIONS[cle], role: 'EDITOR' as Role })),
  },
  {
    titre: 'Pages',
    liens: [
      { href: '/admin/reglement', label: 'Règlement', icone: ScrollText, role: 'EDITOR' },
      ...PAGES_LEGALES.map((cle) => ({ href: cheminEdition(cle), label: libelleSection(cle), icone: FileText, role: 'EDITOR' as Role })),
    ],
  },
  {
    titre: 'Gestion',
    liens: [
      { href: '/admin/medias', label: 'Médias', icone: Images, role: 'EDITOR' },
      { href: '/admin/utilisateurs', label: 'Utilisateurs', icone: UsersRound, role: 'ADMIN' },
      { href: '/admin/journal', label: "Journal d'activité", icone: ScrollText, role: 'ADMIN' },
    ],
  },
]
