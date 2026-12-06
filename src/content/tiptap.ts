// Petites fonctions pour écrire des documents Tiptap (JSON) lisiblement dans
// le contenu par défaut (src/content/defaults.ts). Aucune dépendance.

export interface NoeudTiptap {
  type: string
  attrs?: Record<string, unknown>
  content?: NoeudTiptap[]
  marks?: { type: string; attrs?: Record<string, unknown> }[]
  text?: string
}

export interface DocTiptap {
  type: 'doc'
  content: NoeudTiptap[]
  [cle: string]: unknown
}

type EnLigne = string | NoeudTiptap

const enLigne = (contenu: EnLigne[]): NoeudTiptap[] =>
  contenu.filter((c) => c !== '').map((c) => (typeof c === 'string' ? { type: 'text', text: c } : c))

export const doc = (...blocs: NoeudTiptap[]): DocTiptap => ({ type: 'doc', content: blocs })

export const titre = (texte: string): NoeudTiptap => ({
  type: 'heading',
  attrs: { level: 2 },
  content: [{ type: 'text', text: texte }],
})

export const para = (...contenu: EnLigne[]): NoeudTiptap => ({ type: 'paragraph', content: enLigne(contenu) })

/** Paragraphe au ton atténué. */
export const paraAttenue = (...contenu: EnLigne[]): NoeudTiptap => ({
  type: 'paragraph',
  attrs: { variant: 'muted' },
  content: enLigne(contenu),
})

export const element = (...contenu: EnLigne[]): NoeudTiptap => ({ type: 'listItem', content: [para(...contenu)] })

/** Liste à puces. */
export const liste = (...elements: NoeudTiptap[]): NoeudTiptap => ({ type: 'bulletList', content: elements })

/** Liste sans puces. */
export const listeSimple = (...elements: NoeudTiptap[]): NoeudTiptap => ({
  type: 'bulletList',
  attrs: { variant: 'plain' },
  content: elements,
})

/** Liste à puces resserrée sous son paragraphe. */
export const listeSerree = (...elements: NoeudTiptap[]): NoeudTiptap => ({
  type: 'bulletList',
  attrs: { variant: 'tight' },
  content: elements,
})

/** Encadré (citation). */
export const encadre = (...contenu: EnLigne[]): NoeudTiptap => ({ type: 'blockquote', content: [para(...contenu)] })

/** Texte mis en avant (gras dans l'éditeur, libellé sur le site). */
export const fort = (texte: string): NoeudTiptap => ({ type: 'text', text: texte, marks: [{ type: 'bold' }] })

export const lien = (texte: string, href: string): NoeudTiptap => ({
  type: 'text',
  text: texte,
  marks: [{ type: 'link', attrs: { href } }],
})

export const retourLigne: NoeudTiptap = { type: 'hardBreak' }
