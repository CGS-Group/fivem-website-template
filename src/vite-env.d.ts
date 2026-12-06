/// <reference types="vite/client" />

declare module '*.webp' {
  const src: string
  export default src
}

declare module '*.png' {
  const src: string
  export default src
}

declare module '*.jpg' {
  const src: string
  export default src
}

declare module '*.jpeg' {
  const src: string
  export default src
}

declare module '*.svg' {
  const src: string
  export default src
}

// Variantes responsives des images de src/assets (vite/images-responsives.ts).
declare module 'virtual:images-fournies' {
  export const IMAGES: Record<
    string,
    {
      /** Dimensions de l'image d'origine. */
      largeur: number
      hauteur: number
      /** Repli : la plus grande variante WebP. */
      src: string
      /** srcset AVIF et WebP (« url 640w, … »). */
      avif: string
      webp: string
    }
  >
}
