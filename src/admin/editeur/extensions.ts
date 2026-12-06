// Extensions Tiptap de l'éditeur, reprises de l'ancien CMS : encadrés, blocs
// dépliants, onglets, vidéos YouTube (règlement) et variantes de paragraphe
// et de liste (pages légales). Les nœuds correspondent exactement à ce que
// gardent server/regulations/sanitize.ts et les rendus du site.
import { Extension, Node, mergeAttributes } from '@tiptap/core'

export type VarianteEncadre = 'info' | 'warning' | 'danger' | 'success' | 'tip'
export const VARIANTES_ENCADRE: { valeur: VarianteEncadre; label: string }[] = [
  { valeur: 'info', label: 'Information' },
  { valeur: 'warning', label: 'Attention' },
  { valeur: 'danger', label: 'Danger' },
  { valeur: 'success', label: 'Succès' },
  { valeur: 'tip', label: 'Astuce' },
]

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    callout: {
      basculerEncadre: (variant?: VarianteEncadre) => ReturnType
    }
    details: {
      insererDepliant: () => ReturnType
    }
    tabs: {
      insererOnglets: () => ReturnType
      ajouterOnglet: () => ReturnType
    }
    embed: {
      insererVideo: (url: string) => ReturnType
    }
  }
}

export const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,
  addAttributes() {
    return {
      variant: {
        default: 'info',
        parseHTML: (el) => {
          const v = el.getAttribute('data-variant')
          return VARIANTES_ENCADRE.some((x) => x.valeur === v) ? v : 'info'
        },
        renderHTML: (attrs) => ({ 'data-variant': attrs.variant }),
      },
    }
  },
  parseHTML: () => [{ tag: 'div[data-type="callout"]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'callout' }), 0],
  addCommands() {
    return {
      basculerEncadre:
        (variant = 'info') =>
        ({ commands }) =>
          commands.toggleWrap(this.name, { variant }),
    }
  },
})

export const Details = Node.create({
  name: 'details',
  group: 'block',
  content: 'detailsSummary detailsContent',
  defining: true,
  isolating: true,
  addAttributes() {
    return {
      open: {
        default: false,
        parseHTML: (el) => el.hasAttribute('open'),
        // Toujours ouvert dans l'éditeur ; l'attribut est gardé dans le document.
        renderHTML: () => ({ open: '' }),
      },
    }
  },
  parseHTML: () => [{ tag: 'details[data-type="details"]' }],
  renderHTML: ({ HTMLAttributes }) => ['details', mergeAttributes(HTMLAttributes, { 'data-type': 'details' }), 0],
  addCommands() {
    return {
      insererDepliant:
        () =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            content: [
              { type: 'detailsSummary', content: [{ type: 'text', text: 'Voir plus' }] },
              { type: 'detailsContent', content: [{ type: 'paragraph' }] },
            ],
          }),
    }
  },
})

export const DetailsSummary = Node.create({
  name: 'detailsSummary',
  content: 'inline*',
  defining: true,
  isolating: true,
  parseHTML: () => [{ tag: 'summary' }],
  renderHTML: ({ HTMLAttributes }) => ['summary', HTMLAttributes, 0],
})

export const DetailsContent = Node.create({
  name: 'detailsContent',
  content: 'block+',
  defining: true,
  parseHTML: () => [{ tag: 'div[data-type="details-content"]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'details-content' }), 0],
})

export const Tabs = Node.create({
  name: 'tabs',
  group: 'block',
  content: 'tabsItem+',
  defining: true,
  isolating: true,
  parseHTML: () => [{ tag: 'div[data-type="tabs"]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'tabs' }), 0],
  addCommands() {
    return {
      insererOnglets:
        () =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            content: [
              { type: 'tabsItem', attrs: { label: 'Onglet 1' }, content: [{ type: 'paragraph' }] },
              { type: 'tabsItem', attrs: { label: 'Onglet 2' }, content: [{ type: 'paragraph' }] },
            ],
          }),
      ajouterOnglet:
        () =>
        ({ state, chain }) => {
          const { $from } = state.selection
          for (let d = $from.depth; d > 0; d--) {
            const noeud = $from.node(d)
            if (noeud.type.name !== 'tabs') continue
            const fin = $from.after(d) - 1
            return chain()
              .insertContentAt(fin, { type: 'tabsItem', attrs: { label: `Onglet ${noeud.childCount + 1}` }, content: [{ type: 'paragraph' }] })
              .run()
          }
          return false
        },
    }
  },
})

export const TabsItem = Node.create({
  name: 'tabsItem',
  content: 'block+',
  defining: true,
  addAttributes() {
    return {
      label: {
        default: 'Onglet',
        parseHTML: (el) => el.getAttribute('data-label') ?? 'Onglet',
        renderHTML: (attrs) => ({ 'data-label': attrs.label }),
      },
    }
  },
  parseHTML: () => [{ tag: 'div[data-type="tabs-item"]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'tabs-item' }), 0],
})

/** Adresse d'intégration YouTube d'une URL de vidéo, ou null. */
export function urlVideoYoutube(brute: string): string | null {
  let url: URL
  try {
    url = new URL(brute.trim())
  } catch {
    return null
  }
  if (url.protocol !== 'https:') return null
  const hote = url.hostname.replace(/^(www|m)\./, '')
  let id: string | null = null
  if (hote === 'youtube.com') id = url.pathname.startsWith('/embed/') ? url.pathname.slice(7) : url.searchParams.get('v')
  if (hote === 'youtu.be') id = url.pathname.slice(1)
  return id && /^[\w-]{6,20}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null
}

export const Embed = Node.create({
  name: 'embed',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return { src: { default: null }, provider: { default: null }, sourceUrl: { default: null } }
  },
  parseHTML: () => [{ tag: 'div[data-type="embed"]' }],
  renderHTML({ HTMLAttributes }) {
    const { src } = HTMLAttributes as { src?: string }
    return [
      'div',
      mergeAttributes({ 'data-type': 'embed' }),
      [
        'iframe',
        {
          src: src ?? 'about:blank',
          loading: 'lazy',
          title: 'Vidéo YouTube',
          allow: 'encrypted-media; picture-in-picture',
          referrerpolicy: 'strict-origin-when-cross-origin',
          sandbox: 'allow-scripts allow-presentation allow-popups',
        },
      ],
    ]
  },
  addCommands() {
    return {
      insererVideo:
        (url: string) =>
        ({ commands }) => {
          const src = urlVideoYoutube(url)
          if (!src) return false
          return commands.insertContent({ type: this.name, attrs: { src, provider: 'youtube', sourceUrl: url.trim() } })
        },
    }
  },
})

/** Variantes des pages légales : paragraphe atténué, liste sans puces ou serrée. */
export const VariantesLegales = Extension.create({
  name: 'variantesLegales',
  addGlobalAttributes() {
    return [
      {
        types: ['paragraph', 'bulletList'],
        attributes: {
          variant: {
            default: null,
            parseHTML: (el) => el.getAttribute('data-variant'),
            renderHTML: (attrs) => (attrs.variant ? { 'data-variant': attrs.variant } : {}),
          },
        },
      },
    ]
  },
})

export const EXTENSIONS_REGLEMENT = [Callout, Details, DetailsSummary, DetailsContent, Tabs, TabsItem, Embed]
