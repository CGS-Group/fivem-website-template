import { Fragment, type ReactNode } from 'react'
import { Link } from 'react-router'
import type { Reglages } from '../content/schemas'

/**
 * Rendu des pages légales (documents Tiptap édités dans l'administration)
 * avec exactement le balisage historique du site :
 *   - chaque titre ouvre une <section> ;
 *   - le premier bloc d'une section n'a pas de marge, les suivants « mt-3 » ;
 *   - le gras devient un libellé (« text-white/70 »), une citation un encadré ;
 *   - variantes : paragraphe atténué, liste sans puces, liste resserrée.
 * Le document est assaini à l'écriture par le serveur ; les liens sont
 * revérifiés ici (défense en profondeur). Les variables {{…}} sont remplacées
 * par les réglages du site.
 */

type Marque = { type: string; attrs?: Record<string, unknown> }
type Noeud = { type: string; attrs?: Record<string, unknown>; content?: Noeud[]; marks?: Marque[]; text?: string }

export type VariablesLegales = Record<string, string>

export function variablesLegales(r: Reglages): VariablesLegales {
  return {
    nom: r.nom,
    domaine: r.domaine,
    contact: r.contact,
    hebergeur: r.hebergeur.nom,
    hebergeur_url: r.hebergeur.url,
    hebergeur_domaine: r.hebergeur.domaine,
  }
}

export function remplacerVariables(texte: string, variables: VariablesLegales): string {
  return texte.replace(/\{\{([a-z_]+)\}\}/g, (tout, nom: string) => (Object.hasOwn(variables, nom) ? variables[nom] : tout))
}

/** Lien sûr (http(s), mailto, chemin interne, ancre), sans normalisation ; null sinon. */
function lienSur(brut: unknown): string | null {
  if (typeof brut !== 'string') return null
  const v = brut.trim()
  if (!v || v.length > 2048) return null
  if (/^[/#?]/.test(v)) return v.startsWith('//') ? null : v
  try {
    return ['http:', 'https:', 'mailto:'].includes(new URL(v).protocol) ? v : null
  } catch {
    return null
  }
}

const CLASSE_LIEN = 'text-crimson hover:text-crimson/80 transition-colors'

function enLigne(noeuds: Noeud[] | undefined, v: VariablesLegales): ReactNode[] {
  return (noeuds ?? []).map((n, i) => {
    if (n.type === 'hardBreak') return <br key={i} />
    if (n.type !== 'text' || !n.text) return null
    let rendu: ReactNode = remplacerVariables(n.text, v)
    const marques = n.marks ?? []
    if (marques.some((m) => m.type === 'italic')) rendu = <em>{rendu}</em>
    if (marques.some((m) => m.type === 'bold')) rendu = <span className="text-white/70">{rendu}</span>
    const lien = marques.find((m) => m.type === 'link')
    const href = lien ? lienSur(remplacerVariables(String(lien.attrs?.href ?? ''), v)) : null
    if (href) {
      if (href.startsWith('/')) {
        rendu = (
          <Link to={href} className={CLASSE_LIEN}>
            {rendu}
          </Link>
        )
      } else {
        const externe = /^https?:/i.test(href)
        rendu = (
          <a
            href={href}
            target={externe ? '_blank' : undefined}
            rel={externe ? 'noopener noreferrer' : undefined}
            className={CLASSE_LIEN}
          >
            {rendu}
          </a>
        )
      }
    }
    return <Fragment key={i}>{rendu}</Fragment>
  })
}

/** Contenu d'un élément de liste : ses paragraphes en ligne, puis ses sous-listes. */
function elementListe(n: Noeud, v: VariablesLegales, key: number): ReactNode {
  const enfants: ReactNode[] = []
  ;(n.content ?? []).forEach((c, i) => {
    if (c.type === 'paragraph') {
      if (enfants.length) enfants.push(<br key={`b${i}`} />)
      enfants.push(...enLigne(c.content, v))
    } else if (c.type === 'bulletList' || c.type === 'orderedList') {
      enfants.push(bloc(c, 1, v, i))
    }
  })
  return <li key={key}>{enfants}</li>
}

function classes(...c: (string | false)[]): string | undefined {
  const s = c.filter(Boolean).join(' ')
  return s || undefined
}

function bloc(n: Noeud, rang: number, v: VariablesLegales, key: number): ReactNode {
  const suite = rang > 0
  const variante = typeof n.attrs?.variant === 'string' ? n.attrs.variant : null
  switch (n.type) {
    case 'paragraph':
      return (
        <p key={key} className={classes(suite && 'mt-3', variante === 'muted' && 'text-white/50')}>
          {enLigne(n.content, v)}
        </p>
      )
    case 'heading':
      return (
        <h3 key={key} className="font-dm font-semibold text-white/80 mt-4 mb-2">
          {enLigne(n.content, v)}
        </h3>
      )
    case 'blockquote':
      return (
        <p
          key={key}
          className={classes(suite && 'mt-4', 'text-white/70 bg-white/3 border border-white/6 rounded-lg px-4 py-3')}
        >
          {(n.content ?? []).flatMap((c, i) => [...(i ? [<br key={`b${i}`} />] : []), ...enLigne(c.content, v)])}
        </p>
      )
    case 'bulletList':
    case 'orderedList': {
      const puces = n.type === 'orderedList' ? 'list-decimal list-inside' : variante === 'plain' ? false : 'list-disc list-inside'
      const marge = suite && (variante === 'tight' ? 'mt-2' : 'mt-3')
      const Balise = n.type === 'orderedList' ? 'ol' : 'ul'
      return (
        <Balise key={key} className={classes(puces, marge, 'space-y-1.5 text-white/50')}>
          {(n.content ?? []).map((li, i) => elementListe(li, v, i))}
        </Balise>
      )
    }
    case 'horizontalRule':
      return <hr key={key} className={classes(suite && 'mt-3', 'border-white/10')} />
    default:
      return null
  }
}

const estVide = (n: Noeud) => n.type === 'paragraph' && !(n.content ?? []).length

/** Sections de la page : un titre de niveau 2 ouvre une nouvelle section. */
export function LegalContent({ document, variables }: { document: { content?: unknown[] }; variables: VariablesLegales }) {
  const sections: { titre: Noeud | null; blocs: Noeud[] }[] = []
  for (const brut of (document.content ?? []) as Noeud[]) {
    if (!brut || typeof brut.type !== 'string' || estVide(brut)) continue
    if (brut.type === 'heading' && Number(brut.attrs?.level ?? 2) <= 2) {
      sections.push({ titre: brut, blocs: [] })
    } else {
      if (sections.length === 0) sections.push({ titre: null, blocs: [] })
      sections[sections.length - 1].blocs.push(brut)
    }
  }
  return (
    <>
      {sections.map((s, i) => (
        <section key={i}>
          {s.titre ? (
            <h2 className="font-bebas text-xl text-white/90 tracking-wide mb-3">{enLigne(s.titre.content, variables)}</h2>
          ) : null}
          {s.blocs.map((b, k) => bloc(b, k, variables, k))}
        </section>
      ))}
    </>
  )
}
