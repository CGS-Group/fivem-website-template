// Assemblage de la page HTML à partir du gabarit (index.html construit par
// Vite) et du rendu serveur de React. Reprend la logique de l'ancien
// pré-rendu statique : React 19 émet les balises de
// métadonnées (<title>, <meta>, <link>) en tête du rendu ; on les retire du
// corps et chacune remplace son équivalent statique du gabarit dans <head>.

export const SITE_URL_PLACEHOLDER = '__SITE_URL__'
export const APP_DATA_ID = 'app-data'
const RACINE_VIDE = '<div id="root"></div>'

const HOISTABLE = /^(?:<title>[\s\S]*?<\/title>|<meta\b[^>]*>|<link\b[^>]*>)/

/** Sépare les balises de tête émises par React du reste du rendu. */
export function separerTete(rendu: string): { balises: string[]; corps: string } {
  const balises: string[] = []
  let reste = rendu
  for (let m = reste.match(HOISTABLE); m; m = reste.match(HOISTABLE)) {
    balises.push(m[0])
    reste = reste.slice(m[0].length)
  }
  return { balises, corps: reste }
}

const echapperRe = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Expression qui trouve, dans le <head> statique, la balise équivalente à `balise`. */
function equivalentStatique(balise: string): RegExp | null {
  if (balise.startsWith('<title>')) return /<title>[\s\S]*?<\/title>/
  const attr = (nom: string) => balise.match(new RegExp(`\\s${nom}="([^"]*)"`))?.[1]
  if (balise.startsWith('<meta')) {
    for (const cle of ['name', 'property']) {
      const valeur = attr(cle)
      if (valeur) return new RegExp(`<meta\\s+${cle}="${echapperRe(valeur)}"[^>]*>`)
    }
  }
  if (balise.startsWith('<link') && attr('rel') === 'canonical') return /<link\s+rel="canonical"[^>]*>/
  return null
}

function injecterTete(page: string, balises: string[]): string {
  if (balises.length === 0) return page
  let sortie = page
  for (const balise of balises) {
    const re = equivalentStatique(balise)
    if (re) sortie = sortie.replace(re, '')
  }
  sortie = completerPartage(sortie, balises)
  // Fonction de remplacement : un « $ » dans une balise ne doit pas être interprété.
  return sortie.replace(/<meta name="viewport"[^>]*>/, (viewport) => `${viewport}\n    ${balises.join('\n    ')}`)
}

/** Valeur d'un attribut d'une balise (déjà échappée par React). */
const attribut = (balise: string | undefined, nom: string) => balise?.match(new RegExp(`\\s${nom}="([^"]*)"`))?.[1]

/** Remplace le contenu d'une balise <meta> statique du gabarit. */
function remplacerMeta(page: string, cle: 'name' | 'property', valeur: string, contenu: string): string {
  const re = new RegExp(`(<meta\\s+${cle}="${echapperRe(valeur)}"\\s+content=")[^"]*(")`)
  return page.replace(re, (_m, debut: string, fin: string) => `${debut}${contenu}${fin}`)
}

/**
 * Métadonnées de partage des pages qui ne déclarent que leur titre, leur
 * description et leur adresse (règlement, pages légales, 404) : les balises
 * Open Graph et Twitter du gabarit (celles de l'accueil) reprennent ces
 * valeurs, pour que l'aperçu partagé corresponde à la page. Une page 404
 * (noindex sans adresse canonique) perd l'adresse canonique de l'accueil.
 */
function completerPartage(page: string, balises: string[]): string {
  const trouver = (re: RegExp) => balises.find((b) => re.test(b))
  if (trouver(/^<meta\s[^>]*property="og:/)) return page // la page déclare déjà son partage (accueil)
  let sortie = page
  const titre = trouver(/^<title>/)?.replace(/^<title>|<\/title>$/g, '')
  const description = attribut(trouver(/^<meta\s[^>]*name="description"/), 'content')
  const canonique = attribut(trouver(/^<link\s[^>]*rel="canonical"/), 'href')
  const robots = attribut(trouver(/^<meta\s[^>]*name="robots"/), 'content')
  if (titre) {
    sortie = remplacerMeta(sortie, 'property', 'og:title', titre)
    sortie = remplacerMeta(sortie, 'name', 'twitter:title', titre)
  }
  if (description) {
    sortie = remplacerMeta(sortie, 'property', 'og:description', description)
    sortie = remplacerMeta(sortie, 'name', 'twitter:description', description)
  }
  if (canonique) sortie = remplacerMeta(sortie, 'property', 'og:url', canonique)
  else if (robots && /noindex/i.test(robots)) sortie = sortie.replace(/<link\s+rel="canonical"[^>]*>\n?\s*/, '')
  return sortie
}

/** Échappement HTML d'une valeur d'attribut. */
export function echapperAttribut(valeur: string): string {
  return valeur.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** JSON sûr dans un <script> : pas de « </script> » ni de séparateurs de ligne JS. */
export function jsonPourScript(donnees: unknown): string {
  return JSON.stringify(donnees)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

export const MARQUEUR_DONNEES_STRUCTUREES = '<!--donnees-structurees-->'

/** Compléments de la tête de page calculés par le serveur. */
export interface ComplementsTete {
  /** Blocs JSON-LD (déjà échappés), à la place du marqueur du gabarit. */
  donneesStructurees?: string
  /** Icône du site choisie dans les réglages : remplace les icônes du gabarit. */
  favicon?: string | null
  /** Feuilles de style supplémentaires (administration). */
  css?: readonly string[]
}

function completerTete(page: string, t: ComplementsTete): string {
  let sortie = page.replace(MARQUEUR_DONNEES_STRUCTUREES, () => t.donneesStructurees ?? '')
  if (t.favicon) {
    const href = echapperAttribut(t.favicon)
    let premiere = true
    sortie = sortie.replace(/<link rel="(?:icon|apple-touch-icon)"[^>]*>\n?\s*/g, () => {
      if (!premiere) return ''
      premiere = false
      return `<link rel="icon" href="${href}" />\n    <link rel="apple-touch-icon" href="${href}" />\n    `
    })
  }
  if (t.css?.length) {
    const liens = t.css.map((href) => `<link rel="stylesheet" href="${echapperAttribut(href)}" />`).join('\n    ')
    sortie = sortie.replace('</head>', () => `  ${liens}\n  </head>`)
  }
  return sortie
}

/**
 * Page complète : adresse du site dans le gabarit, balises de tête du rendu,
 * markup dans #root (vide si `rendu` est null : rendu côté client), puis les
 * données de la page dans un bloc JSON non exécuté (compatible CSP).
 */
export function assemblerPage(
  gabarit: string,
  rendu: string | null,
  siteUrl: string,
  donnees: unknown,
  tete: ComplementsTete = {},
): string {
  if (!gabarit.includes(RACINE_VIDE)) {
    throw new Error(`Gabarit HTML invalide : ${RACINE_VIDE} introuvable`)
  }
  // L'adresse est une origine validée (cf. site-url.ts) ; on l'échappe tout de même.
  let page = gabarit.split(SITE_URL_PLACEHOLDER).join(echapperAttribut(siteUrl))
  page = completerTete(page, tete)
  const { balises, corps } = separerTete(rendu ?? '')
  page = injecterTete(page, balises)
  const blocDonnees = `<script type="application/json" id="${APP_DATA_ID}">${jsonPourScript(donnees)}</script>`
  return page.replace(RACINE_VIDE, () => `<div id="root">${corps}</div>${blocDonnees}`)
}
