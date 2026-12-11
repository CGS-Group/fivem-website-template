import { describe, expect, it, vi } from 'vitest'
// Module virtuel fourni par Vite au build : vide ici (rendu des pages sans images fournies).
vi.mock('virtual:images-fournies', () => ({ IMAGES: {} }))
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { assainirDocument, assainirEmbed, assainirHref, LIMITES } from './sanitize.ts'
import { lienValide } from '../../src/content/schemas.ts'
import { lienSur } from '../../src/lib/liens.ts'
import { RegulationContent } from '../../src/lib/regulationRenderer.tsx'
import { LegalContent } from '../../src/lib/legalRenderer.tsx'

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

// ─── INJ-1 à INJ-3 (audit de défense du 11/12/2026) ──────────────────────────
const SITE = 'https://mon-serveur.fr'
/** Liens « internes » que le navigateur résout vers un autre site. */
const VECTEURS = ['/\\evil.example/login', '/\t/evil.example/login', '/\n/evil.example/login', '/ /evil.example', '/\u0000/evil.example', '//evil.example/x']
const docLien = (href: string) => doc({ type: 'paragraph', content: [texte('Lien interne', [{ type: 'link', attrs: { href } }])] })
const hrefRendu = (html: string) => html.match(/<a [^>]*href="([^"]*)"[^>]*>Lien interne/)?.[1]
const rendreLegal = (document: unknown) =>
  renderToString(createElement(StaticRouter, { location: '/cgu' }, createElement(LegalContent, { document: document as never, variables: {} })))

describe('INJ-1 — un lien relatif ne sort jamais du site (une seule règle de lien)', () => {
  it.each(VECTEURS)('%j : refusé par lienSur et assainirHref (comme par lienValide)', (v) => {
    // lienValide (champs du site) refuse déjà ces liens, sauf le caractère NUL
    // (sans effet dans un href : le navigateur ne retire que tabulations et retours à la ligne).
    if (!v.includes('\u0000')) expect(lienValide(v)).toBe(false)
    expect(lienSur(v)).toBeNull()
    expect(assainirHref(v)).toBeNull()
  })

  it.each(VECTEURS)('%j : retiré à l’écriture (profils règlement et légal)', (v) => {
    for (const profil of ['reglement', 'legal'] as const) {
      expect(assainirDocument(docLien(v), profil).content[0]!.content![0]!.marks).toBeUndefined()
    }
  })

  it('les liens sûrs restent acceptés', () => {
    for (const v of ['/reglement', '/reglement/general#sanctions', '#ancre', '?q=1', 'https://exemple.fr/a', 'mailto:contact@exemple.fr']) {
      expect(lienSur(v), v).not.toBeNull()
    }
  })
})

describe('INJ-2 — page légale : un lien invalide déjà en base devient du texte, sans casser le rendu', () => {
  it.each(VECTEURS)('%j : texte simple, pas de lien', (v) => {
    let html = ''
    expect(() => (html = rendreLegal(docLien(v)))).not.toThrow()
    expect(html).toContain('Lien interne')
    expect(hrefRendu(html)).toBeUndefined()
  })

  it('un lien interne valide reste un lien', () => {
    expect(hrefRendu(rendreLegal(docLien('/reglement')))).toBe('/reglement')
  })
})

describe('INJ-3 — rendu du règlement : même règle que l’écriture', () => {
  it.each(VECTEURS)('%j (contenu non assaini en base) : pas de lien', (v) => {
    const html = renderToString(createElement(RegulationContent, { doc: docLien(v) as never }))
    expect(html).toContain('Lien interne')
    expect(hrefRendu(html)).toBeUndefined()
  })

  it('rendu inchangé pour les liens valides', () => {
    const rendre = (href: string) => hrefRendu(renderToString(createElement(RegulationContent, { doc: docLien(href) as never })))
    expect(rendre('/reglement/general')).toBe('/reglement/general')
    expect(rendre('https://exemple.fr/a')).toBe('https://exemple.fr/a')
    expect(new URL(rendre('/reglement')!, SITE).host).toBe('mon-serveur.fr')
  })
})
