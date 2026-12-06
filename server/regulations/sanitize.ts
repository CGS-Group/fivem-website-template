// Assainissement des documents Tiptap à l'écriture : seuls les nœuds, marques
// et attributs que le site sait afficher sont conservés ; les URL dangereuses
// sont retirées. Le rendu du site garde ses propres contrôles (défense en
// profondeur). Deux profils :
//   - « reglement » (src/lib/regulationRenderer.tsx) : encadrés, blocs
//     dépliants, onglets, vidéos ;
//   - « legal » (src/lib/legalRenderer.tsx) : texte simple, avec les variantes
//     de paragraphe et de liste et les variables {{…}} dans les liens.

type Brut = Record<string, unknown>
export type NoeudPropre = {
  type: string
  attrs?: Record<string, unknown>
  content?: NoeudPropre[]
  marks?: { type: string; attrs?: Record<string, unknown> }[]
  text?: string
}

export const LIMITES = {
  profondeur: 24,
  noeuds: 20_000,
  texte: 20_000,
  marques: 8,
}

/** Hôtes d'iframe autorisés : les mêmes que la directive frame-src de la CSP. */
export const HOTES_EMBED = new Set(['www.youtube.com', 'youtube.com', 'www.youtube-nocookie.com', 'youtube-nocookie.com'])
const FOURNISSEURS_EMBED = new Set(['youtube'])
const VARIANTES_CALLOUT = new Set(['info', 'warning', 'danger', 'success', 'tip'])

export type ProfilDocument = 'reglement' | 'legal'
/** Nœuds acceptés par le profil « legal ». */
const NOEUDS_LEGAL = new Set(['text', 'paragraph', 'heading', 'bulletList', 'orderedList', 'listItem', 'blockquote', 'hardBreak', 'horizontalRule'])
const VARIANTES_LEGAL: Record<string, Set<string>> = {
  paragraph: new Set(['muted']),
  bulletList: new Set(['plain', 'tight']),
}
/** Lien fait d'une variable des pages légales : « {{hebergeur_url}} », « mailto:{{contact}} ». */
const RE_LIEN_VARIABLE = /^(mailto:)?\{\{[a-z_]{1,32}\}\}$/

/** Nœuds sans enfant ni attribut particulier. */
const NOEUDS_SIMPLES = new Set([
  'paragraph',
  'bulletList',
  'listItem',
  'blockquote',
  'horizontalRule',
  'hardBreak',
  'detailsSummary',
  'detailsContent',
  'tabs',
])

const estObjet = (v: unknown): v is Brut => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Lien sûr : http(s), mailto, ou relatif interne (/, #, ?). null sinon. */
export function assainirHref(brut: unknown): string | null {
  if (typeof brut !== 'string') return null
  const v = brut.trim()
  if (!v || v.length > 2048) return null
  if (/^[/#?]/.test(v) && !v.startsWith('//')) return v
  let url: URL
  try {
    url = new URL(v)
  } catch {
    return null
  }
  return ['http:', 'https:', 'mailto:'].includes(url.protocol) ? url.toString() : null
}

/** Source d'iframe sûre : HTTPS sur un hôte autorisé. null sinon. */
export function assainirEmbed(brut: unknown): string | null {
  if (typeof brut !== 'string') return null
  let url: URL
  try {
    url = new URL(brut.trim())
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null
  return HOTES_EMBED.has(url.hostname.toLowerCase()) ? url.toString() : null
}

function texteBorne(v: unknown, max: number): string | null {
  return typeof v === 'string' ? v.slice(0, max) : null
}

function assainirMarques(marques: unknown, profil: ProfilDocument): NoeudPropre['marks'] {
  if (!Array.isArray(marques)) return undefined
  const sortie: NonNullable<NoeudPropre['marks']> = []
  for (const m of marques.slice(0, LIMITES.marques)) {
    if (!estObjet(m)) continue
    switch (m.type) {
      case 'bold':
      case 'italic':
      case 'strike':
      case 'code':
        sortie.push({ type: m.type })
        break
      case 'link': {
        const brut = estObjet(m.attrs) ? m.attrs.href : undefined
        const href =
          profil === 'legal' && typeof brut === 'string' && RE_LIEN_VARIABLE.test(brut.trim()) ? brut.trim() : assainirHref(brut)
        if (href) sortie.push({ type: 'link', attrs: { href } })
        break
      }
    }
  }
  return sortie.length ? sortie : undefined
}

class Compteur {
  n = 0
  constructor(readonly profil: ProfilDocument) {}
}

function assainirNoeud(brut: unknown, profondeur: number, compteur: Compteur): NoeudPropre | null {
  if (!estObjet(brut) || typeof brut.type !== 'string') return null
  if (profondeur > LIMITES.profondeur || ++compteur.n > LIMITES.noeuds) return null
  if (compteur.profil === 'legal' && !NOEUDS_LEGAL.has(brut.type)) return null
  const attrs = estObjet(brut.attrs) ? brut.attrs : {}
  const enfants = () => assainirEnfants(brut.content, profondeur + 1, compteur)

  if (compteur.profil === 'legal' && brut.type in VARIANTES_LEGAL) {
    const variante = typeof attrs.variant === 'string' && VARIANTES_LEGAL[brut.type].has(attrs.variant) ? attrs.variant : null
    if (variante) return { type: brut.type, attrs: { variant: variante }, content: enfants() }
  }

  switch (brut.type) {
    case 'text': {
      const text = texteBorne(brut.text, LIMITES.texte)
      if (!text) return null
      const marks = assainirMarques(brut.marks, compteur.profil)
      return marks ? { type: 'text', text, marks } : { type: 'text', text }
    }
    case 'heading': {
      const level = Math.min(6, Math.max(1, Math.trunc(Number(attrs.level) || 2)))
      return { type: 'heading', attrs: { level }, content: enfants() }
    }
    case 'orderedList': {
      const start = Math.trunc(Number(attrs.start))
      return start > 1 && start < 1_000_000
        ? { type: 'orderedList', attrs: { start }, content: enfants() }
        : { type: 'orderedList', content: enfants() }
    }
    case 'codeBlock': {
      const lang = typeof attrs.language === 'string' && /^[a-z0-9+#-]{1,32}$/i.test(attrs.language) ? attrs.language : null
      return lang ? { type: 'codeBlock', attrs: { language: lang }, content: enfants() } : { type: 'codeBlock', content: enfants() }
    }
    case 'callout': {
      const variant = typeof attrs.variant === 'string' && VARIANTES_CALLOUT.has(attrs.variant) ? attrs.variant : 'info'
      return { type: 'callout', attrs: { variant }, content: enfants() }
    }
    case 'details':
      return { type: 'details', attrs: { open: attrs.open === true }, content: enfants() }
    case 'tabsItem':
      return { type: 'tabsItem', attrs: { label: texteBorne(attrs.label, 80) ?? 'Onglet' }, content: enfants() }
    case 'embed': {
      const src = assainirEmbed(attrs.src)
      const provider = typeof attrs.provider === 'string' && FOURNISSEURS_EMBED.has(attrs.provider) ? attrs.provider : null
      if (!src || !provider) return null
      const sourceUrl = assainirHref(attrs.sourceUrl)
      return { type: 'embed', attrs: { src, provider, ...(sourceUrl?.startsWith('https://') ? { sourceUrl } : {}) } }
    }
    default:
      if (!NOEUDS_SIMPLES.has(brut.type)) return null
      if (brut.type === 'horizontalRule' || brut.type === 'hardBreak') return { type: brut.type }
      return { type: brut.type, content: enfants() }
  }
}

function assainirEnfants(contenu: unknown, profondeur: number, compteur: Compteur): NoeudPropre[] {
  if (!Array.isArray(contenu)) return []
  const sortie: NoeudPropre[] = []
  for (const enfant of contenu) {
    const propre = assainirNoeud(enfant, profondeur, compteur)
    if (propre) sortie.push(propre)
  }
  return sortie
}

/** Renvoie une copie nettoyée du document (racine `doc` attendue, validée par TiptapDocSchema). */
export function assainirDocument(
  doc: { type: 'doc'; content?: unknown[] },
  profil: ProfilDocument = 'reglement',
): { type: 'doc'; content: NoeudPropre[] } {
  return { type: 'doc', content: assainirEnfants(doc.content, 1, new Compteur(profil)) }
}

/** Texte brut d'un document (recherche). */
export function texteBrut(noeud: unknown): string {
  if (!estObjet(noeud)) return ''
  if (noeud.type === 'text') return typeof noeud.text === 'string' ? noeud.text : ''
  if (!Array.isArray(noeud.content)) return ''
  const bloc = noeud.type === 'paragraph' || noeud.type === 'heading' || noeud.type === 'listItem'
  const texte = noeud.content.map(texteBrut).join(bloc ? '' : ' ')
  return bloc ? `${texte} ` : texte
}
