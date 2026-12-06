// Modèle du contenu éditable, partagé par le serveur (validation des
// écritures) et l'administration (formulaires générés). Chaque schéma décrit
// exactement les champs qu'affiche le composant correspondant du site : pas de
// constructeur de pages générique, le rendu du site ne change pas.
//
// Le site public n'importe ce fichier qu'en `import type` : zod reste hors du
// paquet JavaScript des visiteurs.
import { z } from 'zod'
import { NOMS_ICONES } from './icones'
import { RESEAUX } from './reseaux'

// ─── Métadonnées des champs (formulaires de l'administration) ────────────────

export type TypeChamp =
  | 'texte'
  | 'texteLong'
  | 'lien'
  | 'image'
  | 'icone'
  | 'couleur'
  | 'nombre'
  | 'choix'
  | 'objet'
  | 'liste'
  | 'document'

export interface MetaChamp {
  type: TypeChamp
  label: string
  aide?: string
  /** Choix proposés (type « choix »). */
  options?: readonly { valeur: string; label: string }[]
  /** Listes : nom du champ qui sert de titre à chaque élément. */
  titreElement?: string
  /** Listes : libellé d'un élément (« Question », « Carte »…). */
  libelleElement?: string
  /** Listes : nombre d'éléments imposé ou borné. */
  min?: number
  max?: number
  /** Profil de l'éditeur de texte riche (type « document »). */
  profil?: 'legal' | 'reglement'
}

/** Registre des métadonnées, lu par le générateur de formulaires (src/admin/form). */
export const champs = z.registry<MetaChamp>()

function avecMeta<S extends z.ZodType>(schema: S, meta: MetaChamp): S {
  champs.add(schema, meta)
  return schema
}

// ─── Briques ─────────────────────────────────────────────────────────────────

type Opts = { aide?: string; max?: number; min?: number }

export const texte = (label: string, { aide, max = 300, min = 0 }: Opts = {}) =>
  avecMeta(z.string().min(min).max(max), { type: 'texte', label, aide })

export const texteLong = (label: string, { aide, max = 4000 }: Opts = {}) =>
  avecMeta(z.string().max(max), { type: 'texteLong', label, aide })

/** Liens spéciaux, résolus au rendu avec les réglages du site. */
export const LIENS_SPECIAUX = {
  '@discord': 'Invitation Discord (réglages)',
  '@jouer': 'Rejoindre le serveur FiveM (réglages)',
} as const

/** Lien sûr : spécial, http(s), mailto, chemin interne ou ancre. */
export function lienValide(v: string): boolean {
  // Object.hasOwn : « constructor », « __proto__ »… ne sont pas des liens spéciaux.
  if (Object.hasOwn(LIENS_SPECIAUX, v)) return true
  if (v.length > 2048 || /\s/.test(v)) return false
  if (v.startsWith('#')) return /^#[A-Za-z0-9_-]*$/.test(v)
  if (v.startsWith('/')) return !v.startsWith('//') && !v.includes('\\')
  try {
    const url = new URL(v)
    return ['http:', 'https:', 'mailto:'].includes(url.protocol)
  } catch {
    return false
  }
}

export const lien = (label: string, aide?: string) =>
  avecMeta(z.string().refine(lienValide, 'lien invalide (https://…, /chemin, #ancre, mailto:…)'), {
    type: 'lien',
    label,
    aide,
  })

/**
 * Valeur d'image : image fournie avec le site (« asset:nom.webp »), média
 * téléversé (« /uploads/<32 hex>.webp ») ou fichier public (« /og-image.jpg »).
 */
export function imageValide(v: string): boolean {
  if (v.startsWith('asset:')) return /^asset:[A-Za-z0-9_.-]{1,120}$/.test(v) && !v.includes('..')
  if (v.startsWith('/uploads/')) return /^\/uploads\/[a-f0-9]{32}\.webp$/.test(v)
  return /^\/[A-Za-z0-9_.-]{1,120}$/.test(v) && !v.includes('..')
}

export const image = (label: string, aide?: string) =>
  avecMeta(z.string().refine(imageValide, 'image invalide'), { type: 'image', label, aide })

/** Image facultative (chaîne vide = aucune). */
export const imageFacultative = (label: string, aide?: string) =>
  avecMeta(z.string().refine((v) => v === '' || imageValide(v), 'image invalide'), { type: 'image', label, aide })

/** Couleur CSS sûre (injectée dans des styles) : #rgb à #rrggbbaa, ou rgb()/rgba(). */
export const RE_COULEUR =
  /^(#[0-9a-fA-F]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*(0|1|0?\.\d{1,3}))?\s*\))$/

export const couleur = (label: string, aide?: string) =>
  avecMeta(z.string().regex(RE_COULEUR, 'couleur attendue (#rrggbb ou rgba(…))'), { type: 'couleur', label, aide })

export const icone = (label: string) => avecMeta(z.enum(NOMS_ICONES), { type: 'icone', label })

export const nombre = (label: string, aide?: string) =>
  avecMeta(z.number().min(0).max(1_000_000_000), { type: 'nombre', label, aide })

export const choix = <const T extends readonly [string, ...string[]]>(
  label: string,
  options: { [K in keyof T]: { valeur: T[K]; label: string } },
) =>
  avecMeta(z.enum(options.map((o) => o.valeur) as unknown as T), {
    type: 'choix',
    label,
    options: options as readonly { valeur: string; label: string }[],
  })

export const objet = <S extends z.ZodRawShape>(label: string, forme: S) =>
  avecMeta(z.object(forme), { type: 'objet', label })

export const liste = <S extends z.ZodType>(
  label: string,
  element: S,
  meta: { titreElement?: string; libelleElement?: string; min?: number; max?: number; aide?: string } = {},
) => {
  let schema = z.array(element)
  if (meta.min !== undefined) schema = schema.min(meta.min)
  schema = schema.max(meta.max ?? 50)
  return avecMeta(schema, { type: 'liste', label, ...meta })
}

/**
 * Document Tiptap : structure de base vérifiée ici ; le contenu est assaini à
 * l'écriture par le serveur (server/regulations/sanitize.ts).
 */
export const TiptapDocSchema = z
  .object({
    type: z.literal('doc'),
    content: z.array(z.unknown()).max(5000).optional(),
  })
  .passthrough()
export type TiptapDoc = z.infer<typeof TiptapDocSchema>

export const document = (label: string, profil: 'legal' | 'reglement', aide?: string) =>
  avecMeta(TiptapDocSchema, { type: 'document', label, profil, aide })

// ─── Réglages du site ────────────────────────────────────────────────────────

const reseau = objet('Réseau', {
  reseau: choix(
    'Réseau',
    RESEAUX.map((r) => ({ valeur: r.id, label: r.label })) as unknown as [
      { valeur: (typeof RESEAUX)[number]['id']; label: string },
      ...{ valeur: (typeof RESEAUX)[number]['id']; label: string }[],
    ],
  ),
  url: lien('Adresse du profil'),
})

export const ReglagesSchema = objet('Réglages du site', {
  nom: texte('Nom du serveur', { min: 1, max: 80, aide: 'Texte alternatif du logo et suffixe des titres de page.' }),
  logo: image('Logo'),
  favicon: imageFacultative('Icône du site (favicon)', 'Vide : les icônes fournies avec le site (dossier public).'),
  discord: lien('Invitation Discord', 'Lien des boutons « Discord » ; le nombre de membres en est déduit.'),
  reseaux: liste('Réseaux sociaux', reseau, { titreElement: 'reseau', libelleElement: 'Réseau', max: 8 }),
  boutique: lien('Boutique'),
  contact: texte('Adresse e-mail de contact', { max: 200, aide: 'Variable {{contact}} des pages légales.' }),
  domaine: texte('Nom de domaine affiché', { max: 200, aide: 'Variable {{domaine}} des pages légales.' }),
  hebergeur: objet('Hébergeur affiché', {
    nom: texte('Nom', { max: 80 }),
    url: lien('Site de l\'hébergeur'),
    domaine: texte('Domaine affiché', { max: 200 }),
  }),
  fivem: avecMeta(z.string().regex(/^[a-z0-9]{3,16}$/i, 'code cfx.re attendu (3 à 16 lettres ou chiffres)'), {
    type: 'texte',
    label: 'Code du serveur FiveM',
    aide: 'La fin de cfx.re/join/xxxxxx (boutons « Jouer » et statut). La variable FIVEM_SERVER_CODE prime.',
  }),
  seo: objet('Référencement', {
    titre: texte('Titre de la page d\'accueil', { min: 1, max: 120 }),
    description: texteLong('Description', { max: 320 }),
    motsCles: texte('Mots-clés', { max: 400 }),
    nomSite: texte('Nom du site (réseaux sociaux)', { max: 80 }),
    descriptionPartage: texteLong('Description au partage (Open Graph)', { max: 320 }),
    descriptionTwitter: texteLong('Description au partage (Twitter / X)', { max: 320 }),
    image: image('Image de partage', 'Format conseillé : 1200 × 630.'),
    genres: liste('Genres (données structurées)', texte('Genre', { max: 40 }), { max: 12 }),
    descriptionReglement: texteLong('Description de la page Règlement', { max: 320 }),
  }),
})

// ─── Sections de l'accueil ───────────────────────────────────────────────────

const lienNav = objet('Lien', { label: texte('Libellé', { max: 60 }), href: lien('Destination') })

export const NavbarSchema = objet('Barre de navigation', {
  liens: liste('Liens', lienNav, { titreElement: 'label', libelleElement: 'Lien', max: 8 }),
  boutonLabel: texte('Bouton (bureau)', { max: 40 }),
  boutonLabelMobile: texte('Bouton (mobile)', { max: 40 }),
  boutonHref: lien('Destination du bouton'),
})

export const HeroSchema = objet('Bandeau d\'accueil', {
  image: image('Image de fond', 'Les variantes mobile et tablette sont choisies automatiquement.'),
  logoAlt: texte('Texte alternatif du logo', { max: 160 }),
  surtitre: texte('Surtitre', { max: 120 }),
  titre: texte('Titre', { max: 80 }),
  titreAccent: texte('Titre (deuxième ligne, en couleur)', { max: 80 }),
  sousTitre: texteLong('Sous-titre', { max: 300 }),
  sousTitreSuite: texteLong('Sous-titre (suite, à la ligne sur ordinateur)', { max: 300 }),
  boutonDiscordLabel: texte('Bouton Discord', { max: 40 }),
  boutonDiscordHref: lien('Destination du bouton Discord'),
  boutonJouerLabel: texte('Bouton Jouer', { max: 40 }),
  boutonJouerHref: lien('Destination du bouton Jouer'),
  statutEnLigne: texte('Statut : joueurs en ligne', { max: 60 }),
  statutHorsLigne: texte('Statut : serveur hors ligne', { max: 60 }),
  defiler: texte('Indication de défilement', { max: 30 }),
})

export const FeaturesSchema = objet('Points forts', {
  titreAccessible: texte('Titre (lu par les lecteurs d\'écran et les moteurs)', { max: 200 }),
  elements: liste(
    'Cartes',
    objet('Carte', {
      icone: icone('Icône'),
      titre: texte('Titre', { max: 60 }),
      description: texteLong('Texte', { max: 600 }),
      couleur: couleur('Couleur de l\'icône'),
      halo: couleur('Halo'),
      bordure: couleur('Bordure de l\'icône'),
    }),
    { titreElement: 'titre', libelleElement: 'Carte', min: 1, max: 8 },
  ),
})

const diapo = objet('Onglet', {
  onglet: texte('Nom de l\'onglet', { max: 40 }),
  surtitre: texte('Surtitre', { max: 80 }),
  titre: texte('Titre', { max: 120 }),
  texte: texteLong('Texte', { max: 1200 }),
  image: image('Image de fond'),
  accent: couleur('Couleur d\'accent'),
})

/** Lore, LegalIllegal et Activities : sections en carrousel (CarouselSection). */
const carrousel = (label: string) =>
  objet(label, {
    surtitre: texte('Surtitre', { max: 80 }),
    titre: texte('Titre', { max: 80 }),
    titreAccent: texte('Titre (deuxième ligne, en couleur)', { max: 80 }),
    boutonLabel: texte('Bouton', { max: 40 }),
    boutonHref: lien('Destination du bouton'),
    onglets: liste('Onglets', diapo, { titreElement: 'onglet', libelleElement: 'Onglet', min: 1, max: 8 }),
  })

export const LoreSchema = carrousel('Côté légal')
export const LegalIllegalSchema = carrousel('Côté détenu')
export const ActivitiesSchema = carrousel('Activités')

const carteGalerie = objet('Carte', {
  titre: texte('Titre', { max: 60 }),
  image: image('Image'),
  categorie: texte('Catégorie', { max: 30 }),
  couleur: couleur('Couleur de la catégorie'),
})

export const GallerySchema = objet('Galerie', {
  surtitre: texte('Surtitre', { max: 80 }),
  titre: texte('Titre', { max: 80 }),
  titreAccent: texte('Titre (deuxième ligne, en couleur)', { max: 80 }),
  rangee1: liste('Première rangée (défile vers la droite)', carteGalerie, {
    titreElement: 'titre',
    libelleElement: 'Carte',
    min: 1,
    max: 16,
  }),
  rangee2: liste('Seconde rangée (défile vers la gauche)', carteGalerie, {
    titreElement: 'titre',
    libelleElement: 'Carte',
    min: 1,
    max: 16,
  }),
})

export const SOURCES_STAT = [
  { valeur: 'joueurs', label: 'Joueurs en ligne (statut FiveM)' },
  { valeur: 'discord', label: 'Membres du Discord' },
  { valeur: 'fixe', label: 'Valeur fixe' },
] as const

export const CtaSchema = objet('Appel à rejoindre', {
  image: image('Image de fond'),
  statistiques: liste(
    'Compteurs',
    objet('Compteur', {
      source: choix('Valeur affichée', SOURCES_STAT),
      valeur: nombre('Valeur fixe', 'Utilisée seulement si « Valeur fixe » est choisie.'),
      suffixe: texte('Suffixe', { max: 10 }),
      label: texte('Libellé', { max: 40 }),
      sousLabel: texte('Précision', { max: 60 }),
      icone: icone('Icône'),
      couleur: couleur('Couleur'),
      halo: couleur('Halo'),
    }),
    { titreElement: 'label', libelleElement: 'Compteur', min: 1, max: 4 },
  ),
  surtitre: texte('Surtitre', { max: 80 }),
  titre: texte('Titre', { max: 80 }),
  titreAccent: texte('Titre (deuxième ligne, en couleur)', { max: 80 }),
  texte: texteLong('Texte', { max: 400 }),
  boutonJouerLabel: texte('Bouton principal', { max: 40 }),
  boutonJouerHref: lien('Destination du bouton principal'),
  boutonDiscordLabel: texte('Bouton secondaire', { max: 40 }),
  boutonDiscordHref: lien('Destination du bouton secondaire'),
  hebergeLabel: texte('Mention de l\'hébergeur', { max: 40, aide: 'Suivie du nom de l\'hébergeur (réglages).' }),
})

export const FaqSchema = objet('Questions fréquentes', {
  surtitre: texte('Surtitre', { max: 80 }),
  titre: texte('Titre', { max: 160 }),
  questions: liste(
    'Questions',
    objet('Question', {
      question: texte('Question', { max: 200 }),
      reponse: texteLong('Réponse', { max: 1500 }),
    }),
    {
      titreElement: 'question',
      libelleElement: 'Question',
      max: 30,
      aide: 'Alimente aussi les données structurées FAQPage (Google, moteurs IA).',
    },
  ),
})

const colonne = objet('Colonne', {
  titre: texte('Titre', { max: 40 }),
  liens: liste('Liens', lienNav, { titreElement: 'label', libelleElement: 'Lien', max: 8 }),
})

export const FooterSchema = objet('Pied de page', {
  marque: texte('Nom (début)', { max: 40 }),
  marqueAccent: texte('Nom (fin, en couleur)', { max: 40 }),
  accroche: texteLong('Accroche', { max: 300 }),
  colonnes: liste('Colonnes de liens', colonne, { titreElement: 'titre', libelleElement: 'Colonne', min: 3, max: 3 }),
  copyright: texte('Copyright', { max: 160, aide: 'Précédé de « © » et de l\'année en cours.' }),
  hebergeLabel: texte('Mention de l\'hébergeur', { max: 40 }),
  statutEnLigne: texte('Statut : en ligne', { max: 40 }),
  statutHorsLigne: texte('Statut : hors ligne', { max: 40 }),
})

// ─── Pages légales ───────────────────────────────────────────────────────────

const VARIABLES_LEGALES =
  'Variables remplacées par les réglages : {{nom}}, {{domaine}}, {{contact}}, {{hebergeur}}, {{hebergeur_url}}, {{hebergeur_domaine}}.'

const pageLegale = (label: string) =>
  objet(label, {
    titre: texte('Titre', { min: 1, max: 120 }),
    description: texteLong('Description (moteurs de recherche)', { max: 320 }),
    miseAJour: texte('Mention de mise à jour', { max: 120 }),
    document: document('Contenu', 'legal', VARIABLES_LEGALES),
  })

export const CguSchema = pageLegale('Conditions générales d\'utilisation')
export const MentionsSchema = pageLegale('Mentions légales')
export const ConfidentialiteSchema = pageLegale('Politique de confidentialité')

// ─── Registre ────────────────────────────────────────────────────────────────

export const SCHEMAS = {
  reglages: ReglagesSchema,
  navbar: NavbarSchema,
  hero: HeroSchema,
  features: FeaturesSchema,
  lore: LoreSchema,
  'legal-illegal': LegalIllegalSchema,
  activities: ActivitiesSchema,
  gallery: GallerySchema,
  cta: CtaSchema,
  faq: FaqSchema,
  footer: FooterSchema,
  cgu: CguSchema,
  'mentions-legales': MentionsSchema,
  confidentialite: ConfidentialiteSchema,
} as const

export type CleContenu = keyof typeof SCHEMAS
export type Contenus = { [K in CleContenu]: z.infer<(typeof SCHEMAS)[K]> }

export type Reglages = Contenus['reglages']
export type Hero = Contenus['hero']
export type PageLegale = Contenus['cgu']
