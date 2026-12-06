import { useState, type JSX, type ReactNode } from 'react'
import { useSiteHost } from '../config'

/**
 * Rendu d'un document Tiptap JSON vers React, sans dépendre de @tiptap/html
 * (qui nécessite un DOM serveur). On marche l'arbre nous-mêmes ; le JSON est
 * petit et le set de nœuds supportés est fini.
 *
 * Nœuds standards (StarterKit) + extensions custom : callout, details/summary,
 * tabs/tabsItem, embed. Marks : bold, italic, strike, code, link.
 */

type Mark = { type: string; attrs?: Record<string, unknown> }
/** Contexte du rendu : hôte du site (liens internes ouverts dans le même onglet). */
type RenderCtx = { siteHost: string }

type Node = {
  type: string
  attrs?: Record<string, unknown>
  content?: Node[]
  marks?: Mark[]
  text?: string
}

let keySeed = 0
const nextKey = () => `n${++keySeed}`

/**
 * Whitelist des schémas autorisés pour les hrefs venant de Tiptap.
 * Retourne l'URL si elle est sûre, `null` sinon (le lien est alors rendu en texte brut).
 *
 * `new URL` est utilisé pour les schémas absolus ; les URLs relatives sont
 * acceptées si elles commencent par `/`, `#` ou `?` (chemins internes ou ancres).
 */
function sanitizeHref(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  // Liens internes / ancres / query-only.
  if (trimmed.startsWith('/') || trimmed.startsWith('#') || trimmed.startsWith('?')) {
    return trimmed
  }
  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    return null
  }
  const proto = url.protocol.toLowerCase()
  if (proto === 'http:' || proto === 'https:' || proto === 'mailto:') {
    return url.toString()
  }
  return null
}

/**
 * Vrai si l'URL absolue pointe vers le site lui-même (ou un de ses
 * sous-domaines) : le lien s'ouvre alors dans le même onglet.
 */
function isSameSite(href: string, siteHost: string): boolean {
  try {
    const host = new URL(href).host
    return host === siteHost || host.endsWith(`.${siteHost}`)
  } catch {
    return false
  }
}

/**
 * SÉCURITÉ — les embeds proviennent du contenu Tiptap (édité dans l'administration). On
 * n'autorise comme `src` d'iframe que les hôtes vidéo whitelistés, cohérents
 * avec la directive `frame-src` du CSP (server/security-headers.ts). Toute autre
 * source est rejetée (pas de rendu) pour éviter une iframe arbitraire.
 */
const ALLOWED_EMBED_HOSTS = new Set([
  'www.youtube.com',
  'youtube.com',
  'www.youtube-nocookie.com',
  'youtube-nocookie.com',
])

function sanitizeEmbedSrc(raw: string | undefined): string | null {
  if (!raw) return null
  let url: URL
  try {
    url = new URL(raw.trim())
  } catch {
    return null
  }
  if (url.protocol.toLowerCase() !== 'https:') return null
  return ALLOWED_EMBED_HOSTS.has(url.host.toLowerCase()) ? url.toString() : null
}

function renderMarks(node: Node, children: ReactNode, ctx: RenderCtx): ReactNode {
  if (!node.marks?.length) return children
  let acc: ReactNode = children
  // Apply marks outside-in.
  for (const mark of node.marks) {
    const k = nextKey()
    switch (mark.type) {
      case 'bold':
        acc = <strong key={k}>{acc}</strong>
        break
      case 'italic':
        acc = <em key={k}>{acc}</em>
        break
      case 'strike':
        acc = <s key={k}>{acc}</s>
        break
      case 'code':
        acc = (
          <code key={k} className="rounded-sm bg-white/10 px-1.5 py-0.5 text-[0.9em] text-amber-200">
            {acc}
          </code>
        )
        break
      case 'link': {
        // SÉCURITÉ — whitelist stricte des schémas pour empêcher un XSS stocké
        // (`javascript:`, `data:`, `vbscript:`). On accepte http(s), mailto et
        // les liens relatifs internes. Toute autre URL → rendu en texte brut.
        const raw = String(mark.attrs?.href ?? '')
        const safe = sanitizeHref(raw)
        if (!safe) {
          // Fallback : on garde le texte sans rendre de <a>.
          acc = <span key={k}>{acc}</span>
          break
        }
        const isExternal = /^https?:\/\//.test(safe) && !isSameSite(safe, ctx.siteHost)
        acc = (
          <a
            key={k}
            href={safe}
            target={isExternal ? '_blank' : undefined}
            rel={isExternal ? 'noopener noreferrer' : undefined}
            className="text-orange-400 underline-offset-2 hover:underline"
          >
            {acc}
          </a>
        )
        break
      }
    }
  }
  return acc
}

function renderChildren(content: Node[] | undefined, ctx: RenderCtx): ReactNode[] {
  if (!content) return []
  return content.map((n) => renderNode(n, ctx))
}

/** Extrait l'id d'ancre d'un heading (slug du texte). */
function headingId(node: Node): string {
  const text = nodeText(node)
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80)
}

export function nodeText(node: Node): string {
  if (node.type === 'text') return node.text ?? ''
  if (!node.content) return ''
  return node.content.map(nodeText).join('')
}

function renderNode(node: Node, ctx: RenderCtx): ReactNode {
  const key = nextKey()
  switch (node.type) {
    case 'doc':
      return <>{renderChildren(node.content, ctx)}</>
    case 'paragraph':
      return (
        <p key={key} className="my-4 leading-relaxed text-white/85">
          {renderChildren(node.content, ctx)}
        </p>
      )
    case 'heading': {
      const level = Math.min(6, Math.max(1, Number(node.attrs?.level ?? 2))) as 1 | 2 | 3 | 4 | 5 | 6
      const Tag = (`h${level}`) as keyof JSX.IntrinsicElements
      const id = headingId(node)
      const cls =
        level === 1
          ? 'mt-10 mb-4 text-3xl font-bold tracking-tight'
          : level === 2
          ? 'mt-10 mb-3 text-2xl font-bold tracking-tight'
          : level === 3
          ? 'mt-8 mb-2 text-xl font-semibold'
          : 'mt-6 mb-2 text-lg font-semibold'
      return (
        <Tag key={key} id={id} className={`${cls} text-white scroll-mt-24 group`}>
          <a href={`#${id}`} className="no-underline">
            {renderChildren(node.content, ctx)}
            <span className="ml-2 text-white/30 opacity-0 transition group-hover:opacity-100">#</span>
          </a>
        </Tag>
      )
    }
    case 'bulletList':
      return (
        <ul key={key} className="my-4 list-disc space-y-1 pl-6 text-white/85">
          {renderChildren(node.content, ctx)}
        </ul>
      )
    case 'orderedList':
      return (
        <ol key={key} className="my-4 list-decimal space-y-1 pl-6 text-white/85">
          {renderChildren(node.content, ctx)}
        </ol>
      )
    case 'listItem':
      return (
        <li key={key} className="leading-relaxed">
          {renderChildren(node.content, ctx)}
        </li>
      )
    case 'blockquote':
      return (
        <blockquote key={key} className="my-4 border-l-4 border-orange-500/50 bg-white/5 px-4 py-2 italic text-white/75">
          {renderChildren(node.content, ctx)}
        </blockquote>
      )
    case 'codeBlock': {
      const lang = String(node.attrs?.language ?? '')
      return (
        <pre key={key} className="my-4 overflow-x-auto rounded-lg bg-black/60 p-4 text-sm" data-lang={lang}>
          <code className="text-white/90">{nodeText(node)}</code>
        </pre>
      )
    }
    case 'horizontalRule':
      return <hr key={key} className="my-8 border-white/10" />
    case 'hardBreak':
      return <br key={key} />
    case 'text':
      return renderMarks(node, node.text ?? '', ctx)

    // ─── Extensions custom ──────────────────────────────────────────────────
    case 'callout': {
      const variant = String(node.attrs?.variant ?? 'info') as
        | 'info' | 'warning' | 'danger' | 'success' | 'tip'
      const styles: Record<string, string> = {
        info: 'border-blue-400/60 bg-blue-500/10 text-blue-50',
        warning: 'border-amber-400/60 bg-amber-500/10 text-amber-50',
        danger: 'border-red-400/60 bg-red-500/10 text-red-50',
        success: 'border-green-400/60 bg-green-500/10 text-green-50',
        tip: 'border-fuchsia-400/60 bg-fuchsia-500/10 text-fuchsia-50',
      }
      const icons: Record<string, string> = { info: 'ℹ', warning: '⚠', danger: '✖', success: '✓', tip: '💡' }
      return (
        <aside
          key={key}
          className={`my-6 flex gap-3 border-l-4 px-4 py-3 rounded-r ${styles[variant] ?? styles.info}`}
          role="note"
        >
          <span className="select-none text-xl leading-tight" aria-hidden>
            {icons[variant] ?? icons.info}
          </span>
          <div className="flex-1 [&>p]:my-1">{renderChildren(node.content, ctx)}</div>
        </aside>
      )
    }
    case 'details':
      return (
        <details key={key} className="my-4 rounded-lg border border-white/10 bg-white/5 px-4 py-3">
          {renderChildren(node.content, ctx)}
        </details>
      )
    case 'detailsSummary':
      return (
        <summary key={key} className="cursor-pointer select-none font-semibold text-white">
          {renderChildren(node.content, ctx)}
        </summary>
      )
    case 'detailsContent':
      return <div key={key} className="mt-2">{renderChildren(node.content, ctx)}</div>
    case 'tabs':
      return <RegulationTabs key={key} node={node} ctx={ctx} />
    case 'tabsItem':
      return <div key={key}>{renderChildren(node.content, ctx)}</div>
    case 'embed': {
      const provider = node.attrs?.provider as string | undefined
      const src = sanitizeEmbedSrc(node.attrs?.src as string | undefined)
      if (!src || !provider) return null
      return (
        <div key={key} className="my-6 aspect-video overflow-hidden rounded-lg bg-black">
          <iframe
            src={src}
            loading="lazy"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            allow="accelerometer; encrypted-media; picture-in-picture"
            sandbox="allow-scripts allow-presentation"
            className="h-full w-full"
            title={`Embed ${provider}`}
          />
        </div>
      )
    }
    default:
      return null
  }
}

// Composant tabs avec sélection active (besoin d'un état → composant React).
function RegulationTabs({ node, ctx }: { node: Node; ctx: RenderCtx }) {
  const items = node.content?.filter((n) => n.type === 'tabsItem') ?? []
  const [active, setActive] = useState(0)
  if (items.length === 0) return null
  return (
    <div className="my-6 rounded-lg border border-white/10 bg-white/5">
      <div role="tablist" className="flex flex-wrap gap-1 border-b border-white/10 p-1">
        {items.map((it, i) => {
          const label = String(it.attrs?.label ?? `Onglet ${i + 1}`)
          const selected = active === i
          return (
            <button
              key={i}
              role="tab"
              aria-selected={selected}
              onClick={() => setActive(i)}
              className={`rounded-md px-3 py-1.5 text-sm transition ${
                selected ? 'bg-orange-500 text-white' : 'text-white/70 hover:bg-white/5'
              }`}
            >
              {label}
            </button>
          )
        })}
      </div>
      <div role="tabpanel" className="px-4 py-3">
        {renderChildren(items[active]?.content, ctx)}
      </div>
    </div>
  )
}

/**
 * Point d'entrée public.
 */
export function RegulationContent({ doc }: { doc: unknown }) {
  const siteHost = useSiteHost()
  // Validation laxiste — on accepte tout objet ressemblant à un doc Tiptap
  // (le contenu est déjà assaini à l'écriture, cf. server/regulations/sanitize.ts).
  if (!doc || typeof doc !== 'object') return null
  keySeed = 0
  return <div className="regulation-content">{renderNode(doc as Node, { siteHost })}</div>
}

/**
 * Extrait la liste des headings (h2 + h3) pour la table des matières.
 */
export function extractHeadings(doc: unknown): { id: string; text: string; level: 2 | 3 }[] {
  const out: { id: string; text: string; level: 2 | 3 }[] = []
  const visit = (node: Node) => {
    if (node.type === 'heading') {
      const lvl = Number(node.attrs?.level ?? 2)
      if (lvl === 2 || lvl === 3) {
        out.push({ id: headingId(node), text: nodeText(node), level: lvl })
      }
    }
    node.content?.forEach(visit)
  }
  if (doc && typeof doc === 'object') visit(doc as Node)
  return out
}
