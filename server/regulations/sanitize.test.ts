import { describe, expect, it } from 'vitest'
import { assainirDocument, assainirEmbed, assainirHref, LIMITES } from './sanitize.ts'

const doc = (...content: unknown[]) => ({ type: 'doc' as const, content })
const texte = (text: string, marks?: unknown[]) => ({ type: 'text', text, ...(marks ? { marks } : {}) })
const lien = (href: string) => ({ type: 'link', attrs: { href, target: '_blank', onclick: 'x()' } })

describe('assainissement des documents Tiptap', () => {
  it('garde les nœuds et marques affichés par le site', () => {
    const entree = doc(
      { type: 'heading', attrs: { level: 2 }, content: [texte('Titre')] },
      { type: 'paragraph', content: [texte('gras', [{ type: 'bold' }]), { type: 'hardBreak' }, texte('lien', [lien('https://exemple.fr/a')])] },
      { type: 'callout', attrs: { variant: 'warning' }, content: [{ type: 'paragraph', content: [texte('attention')] }] },
      { type: 'tabs', content: [{ type: 'tabsItem', attrs: { label: 'Onglet A' }, content: [] }] },
    )
    expect(assainirDocument(entree)).toEqual(
      doc(
        { type: 'heading', attrs: { level: 2 }, content: [texte('Titre')] },
        {
          type: 'paragraph',
          content: [texte('gras', [{ type: 'bold' }]), { type: 'hardBreak' }, texte('lien', [{ type: 'link', attrs: { href: 'https://exemple.fr/a' } }])],
        },
        { type: 'callout', attrs: { variant: 'warning' }, content: [{ type: 'paragraph', content: [texte('attention')] }] },
        { type: 'tabs', content: [{ type: 'tabsItem', attrs: { label: 'Onglet A' }, content: [] }] },
      ),
    )
  })

  it('retire les liens javascript:, data: et vbscript: (texte conservé)', () => {
    for (const href of ['javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,<script>', 'vbscript:x', '//evil.example/x']) {
      const propre = assainirDocument(doc({ type: 'paragraph', content: [texte('clic', [lien(href)])] }))
      expect(propre.content[0]!.content).toEqual([texte('clic')])
    }
    expect(assainirHref('/reglement#a')).toBe('/reglement#a')
    expect(assainirHref('mailto:contact@example.com')).toBe('mailto:contact@example.com')
  })

  it('n\'autorise que les iframes YouTube en HTTPS', () => {
    const embed = (src: string, provider = 'youtube') => doc({ type: 'embed', attrs: { src, provider } })
    expect(assainirDocument(embed('https://www.youtube.com/embed/abc123')).content).toHaveLength(1)
    expect(assainirDocument(embed('https://evil.example/embed')).content).toHaveLength(0)
    expect(assainirDocument(embed('http://www.youtube.com/embed/abc')).content).toHaveLength(0)
    expect(assainirDocument(embed('javascript:alert(1)')).content).toHaveLength(0)
    expect(assainirDocument(embed('https://www.youtube.com/embed/abc', 'inconnu')).content).toHaveLength(0)
    expect(assainirEmbed('https://user:pass@www.youtube.com/embed/x')).toBeNull()
  })

  it('supprime les nœuds inconnus, les attributs et clés en trop', () => {
    const propre = assainirDocument(
      doc(
        { type: 'script', content: [texte('alert(1)')] },
        { type: 'image', attrs: { src: 'https://exemple.fr/x.png' } },
        { type: 'paragraph', attrs: { style: 'color:red', class: 'x' }, html: '<b>x</b>', content: [texte('ok')] },
        { type: 'callout', attrs: { variant: '"><script>' }, content: [] },
        { type: 'heading', attrs: { level: 99 }, content: [] },
        { type: 'codeBlock', attrs: { language: 'js" onload="x' }, content: [texte('code')] },
      ),
    )
    expect(propre.content).toEqual([
      { type: 'paragraph', content: [texte('ok')] },
      { type: 'callout', attrs: { variant: 'info' }, content: [] },
      { type: 'heading', attrs: { level: 6 }, content: [] },
      { type: 'codeBlock', content: [texte('code')] },
    ])
  })

  it('borne la profondeur et la taille des textes', () => {
    let profond: Record<string, unknown> = texte('fond')
    for (let i = 0; i < LIMITES.profondeur + 10; i++) profond = { type: 'blockquote', content: [profond] }
    const propre = JSON.stringify(assainirDocument(doc(profond)))
    expect(propre).not.toContain('fond')
    const long = assainirDocument(doc({ type: 'paragraph', content: [texte('a'.repeat(LIMITES.texte + 500))] }))
    expect(long.content[0]!.content![0]!.text).toHaveLength(LIMITES.texte)
  })
})
