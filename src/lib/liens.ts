// Validation des liens venus du contenu (documents Tiptap du règlement et des
// pages légales) : une seule règle pour l'écriture (server/regulations/
// sanitize.ts) et pour le rendu (legalRenderer.tsx, regulationRenderer.tsx),
// alignée sur `lienValide` (src/content/schemas.ts).
//
// Un lien relatif (/chemin, #ancre, ?requête) doit rester sur le site : le
// navigateur lit « \ » comme « / » et ignore les tabulations et retours à la
// ligne, si bien que « /\hôte » ou « /<TAB>/hôte » ouvriraient un autre site.

/** Espace (dont tabulation et retour à la ligne), caractère de contrôle ou « \ ». */
const CARACTERE_INTERDIT = /[\s\\\u0000-\u001f\u007f]/
const PROTOCOLES = ['http:', 'https:', 'mailto:']

/** Lien relatif qui reste sur le site : commence par /, # ou ?, jamais par //, sans « \ », espace ni caractère de contrôle. */
export function relatifSur(v: string): boolean {
  return /^[/#?]/.test(v) && !v.startsWith('//') && !CARACTERE_INTERDIT.test(v)
}

/** Chemin interne du site (commence par une seule « / »), cf. relatifSur. */
export function cheminInterneSur(v: string): boolean {
  return v.startsWith('/') && relatifSur(v)
}

/**
 * Lien sûr : http(s), mailto ou relatif interne (cf. relatifSur). Renvoie le
 * lien sans espaces de bord (un lien absolu est normalisé si `normaliser`),
 * ou null.
 */
export function lienSur(brut: unknown, { normaliser = false }: { normaliser?: boolean } = {}): string | null {
  if (typeof brut !== 'string') return null
  const v = brut.trim()
  if (!v || v.length > 2048) return null
  if (/^[/#?]/.test(v)) return relatifSur(v) ? v : null
  let url: URL
  try {
    url = new URL(v)
  } catch {
    return null
  }
  if (!PROTOCOLES.includes(url.protocol.toLowerCase())) return null
  return normaliser ? url.toString() : v
}
