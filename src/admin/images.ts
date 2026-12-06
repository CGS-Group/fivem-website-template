// Sources d'images de l'administration : médias envoyés (API) et images
// fournies avec le site (src/assets).
import { IMAGES_FOURNIES, miniatureImage, urlImage } from '../content/images'
import type { ImageChoix, SourcesImages } from '../ui'
import { requete } from './api'

export interface Media {
  id: string
  fileName: string
  originalName: string
  sourceFormat: string
  width: number
  height: number
  size: number
  createdAt: string
  url: string
  utilise: boolean
  uploadedBy: { id: string; nom: string } | null
}

const versChoix = (m: Media): ImageChoix => ({ valeur: m.url, url: m.url.replace(/\.webp$/, '-640.webp'), nom: m.originalName })

/** Images fournies (leurs variantes responsives sont générées au build). */
const FOURNIES: ImageChoix[] = Object.keys(IMAGES_FOURNIES)
  .sort()
  .map((nom) => ({ valeur: `asset:${nom}`, url: miniatureImage(nom), nom }))

export async function envoyerMedia(fichier: File): Promise<Media> {
  const form = new FormData()
  form.append('fichier', fichier)
  const r = await requete<Media>('POST', '/api/admin/medias', form)
  if (!r.ok || !r.data) throw new Error(r.erreur ?? 'Envoi impossible')
  return r.data
}

export const SOURCES_IMAGES: SourcesImages = {
  imagesFournies: FOURNIES,
  url: (v) => (/^\/uploads\/[a-f0-9]{32}\.webp$/.test(v) ? v.replace(/\.webp$/, '-640.webp') : v.startsWith('asset:') ? miniatureImage(v.slice(6)) : urlImage(v)),
  chargerMedias: async () => {
    const r = await requete<{ medias: Media[] }>('GET', '/api/admin/medias')
    if (!r.ok || !r.data) throw new Error(r.erreur ?? 'Médias indisponibles')
    return r.data.medias.map(versChoix)
  },
  envoyer: async (f) => versChoix(await envoyerMedia(f)),
}
