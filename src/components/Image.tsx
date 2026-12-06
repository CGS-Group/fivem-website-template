import type { ImgHTMLAttributes } from 'react'
import { sourcesImage } from '../content/images'

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'srcSet' | 'sizes'> & {
  /** Valeur d'image du contenu (« asset:… », « /uploads/… », « /fichier »). */
  valeur: string
  /** Largeur affichée (attribut sizes), pour que le navigateur choisisse la bonne variante. */
  sizes: string
}

/**
 * Image du site avec ses variantes : <picture> AVIF + WebP pour les images
 * fournies, srcset WebP pour les médias téléversés. Les classes et le style
 * restent sur l'<img> ; le <picture> n'a pas de style (pas de `display:
 * contents` : les <source> deviendraient des éléments de la mise en page).
 */
export default function Image({ valeur, sizes, width, height, alt, ...img }: Props) {
  const s = sourcesImage(valeur)
  const dimensions = { width: width ?? s.largeur, height: height ?? s.hauteur }
  if (!s.avif) {
    return <img src={s.src} srcSet={s.webp} sizes={s.webp ? sizes : undefined} alt={alt} {...dimensions} {...img} />
  }
  return (
    <picture>
      <source type="image/avif" srcSet={s.avif} sizes={sizes} />
      <source type="image/webp" srcSet={s.webp} sizes={sizes} />
      <img src={s.src} alt={alt} {...dimensions} {...img} />
    </picture>
  )
}
