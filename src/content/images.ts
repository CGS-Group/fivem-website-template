// Résolution des valeurs d'image du contenu en adresses servies :
//   « asset:nom.webp »          image fournie avec le site (src/assets), variantes
//                               AVIF/WebP générées au build (vite/images-responsives.ts)
//   « /uploads/<id>.webp »      média téléversé (variantes -640 et -1280 générées à l'envoi)
//   « /fichier.ext »            fichier du dossier public
import { IMAGES } from 'virtual:images-fournies'
import { LARGEURS_MEDIA, RE_URL_MEDIA } from './medias'

// Ce module passe par Vite (module virtuel des images du build) : le serveur
// ne l'importe pas directement, il reçoit `urlImage` du rendu serveur
// (src/entry-server.tsx).

/** Images fournies avec le site : nom de fichier → URL (plus grande variante WebP). */
export const IMAGES_FOURNIES: Record<string, string> = Object.fromEntries(
  Object.entries(IMAGES).map(([nom, image]) => [nom, image.src]),
)

/** Adresse d'une image du contenu (chaîne vide si inconnue). */
export function urlImage(valeur: string): string {
  if (valeur.startsWith('asset:')) return IMAGES_FOURNIES[valeur.slice(6)] ?? ''
  return valeur
}

/**
 * Miniature d'une image fournie (variante WebP d'au moins 640 px, ou la plus
 * grande) : vignettes de l'administration.
 */
export function miniatureImage(nom: string): string {
  const image = IMAGES[nom]
  if (!image) return ''
  const candidats = image.webp.split(', ').map((c) => {
    const [url, largeur] = c.split(' ')
    return { url, largeur: parseInt(largeur, 10) }
  })
  return (candidats.find((c) => c.largeur >= 640) ?? candidats[candidats.length - 1]).url
}

/** Sources d'une image pour un <img srcset> / <picture>. */
export interface SourcesImage {
  src: string
  /** srcset AVIF (images fournies seulement). */
  avif?: string
  /** srcset WebP. */
  webp?: string
  /** Dimensions intrinsèques, si connues. */
  largeur?: number
  hauteur?: number
}

/** Plus grande largeur d'un média téléversé (cf. server/medias.ts). */
const LARGEUR_MAX_MEDIA = 1920

export function sourcesImage(valeur: string): SourcesImage {
  if (valeur.startsWith('asset:')) {
    const image = IMAGES[valeur.slice(6)]
    if (!image) return { src: '' }
    return { src: image.src, avif: image.avif, webp: image.webp, largeur: image.largeur, hauteur: image.hauteur }
  }
  if (RE_URL_MEDIA.test(valeur)) {
    // Les variantes ne sont jamais agrandies : pour un petit média, elles ont
    // la taille de l'original, ce qui reste juste pour le navigateur.
    const base = valeur.slice(0, -5)
    const webp = [...LARGEURS_MEDIA.map((l) => `${base}-${l}.webp ${l}w`), `${valeur} ${LARGEUR_MAX_MEDIA}w`].join(', ')
    return { src: valeur, webp }
  }
  return { src: valeur }
}

/**
 * Taille affichée d'une image en `object-cover` sur toute la largeur et au
 * moins toute la hauteur de l'écran (sections plein écran) : en portrait,
 * c'est la hauteur qui impose la largeur rendue.
 */
export function taillesPleinEcran(largeur = 16, hauteur = 9): string {
  const ratio = largeur / hauteur
  return `(max-aspect-ratio: ${largeur}/${hauteur}) ${Math.ceil(ratio * 100)}vh, 100vw`
}
