// Médias téléversés depuis l'administration : contrôle du type réel (signature
// du fichier, jamais l'extension ni le Content-Type annoncé), SVG refusé,
// ré-encodage WebP avec `sharp` (métadonnées retirées, orientation appliquée),
// variantes de largeur, noms aléatoires, stockage dans DATA_DIR/uploads.
//
// Coût borné : 25 Mpx décodés au plus, un seul traitement à la fois dans le
// processus (file d'attente courte, au-delà refus « busy »), libvips sur un
// seul fil et sans cache. Le rendu des images produites ne change pas.
import fs from 'node:fs/promises'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import sharp, { type Metadata, type OutputInfo } from 'sharp'
import { LARGEURS_MEDIA } from '../src/content/medias.ts'

export type FormatImage = 'jpeg' | 'png' | 'gif' | 'webp' | 'avif'

/** Largeur maximale du fichier principal. */
const LARGEUR_MAX = 1920
/** Pixels décodés au plus (bombe de décompression ; 25 Mpx couvrent une photo 6000 × 4000). */
const PIXELS_MAX = 25_000_000
/** Message d'une image qui dépasse le plafond de pixels (413 too_large). */
export const MESSAGE_TROP_DE_PIXELS = 'Image trop grande : 25 mégapixels au plus (par exemple 6000 × 4000)'
/** Erreur de sharp quand l'image dépasse limitInputPixels. */
const estDepassementPixels = (err: unknown) => /pixel limit/i.test((err as Error)?.message ?? '')

/** Envois en attente au plus derrière le traitement en cours ; au-delà, refus (503). */
export const ATTENTES_MAX_IMAGES = 4

// Un seul fil de calcul par image et pas de cache d'opérations ni de
// fichiers : la mémoire et le processeur pris par un envoi restent bornés.
sharp.concurrency(1)
sharp.cache(false)
/** Nom de fichier servi : 32 caractères hexadécimaux, variante éventuelle. */
export const RE_FICHIER_MEDIA = /^([a-f0-9]{32})(?:-(\d{3,4}))?\.webp$/

const commencePar = (buf: Uint8Array, octets: number[], decalage = 0) =>
  buf.length >= decalage + octets.length && octets.every((o, i) => buf[decalage + i] === o)
const ascii = (buf: Uint8Array, debut: number, fin: number) => String.fromCharCode(...buf.subarray(debut, fin))

/** Format d'image d'après la signature du fichier, ou null s'il n'est pas accepté. */
export function detecterFormat(buf: Uint8Array): FormatImage | null {
  if (commencePar(buf, [0xff, 0xd8, 0xff])) return 'jpeg'
  if (commencePar(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png'
  if (buf.length >= 6 && (ascii(buf, 0, 6) === 'GIF87a' || ascii(buf, 0, 6) === 'GIF89a')) return 'gif'
  if (buf.length >= 12 && ascii(buf, 0, 4) === 'RIFF' && ascii(buf, 8, 12) === 'WEBP') return 'webp'
  // AVIF : boîte ISO « ftyp » dont la marque (principale ou compatible) est avif/avis.
  if (buf.length >= 16 && ascii(buf, 4, 8) === 'ftyp') {
    const taille = Math.min(((buf[0] << 24) | (buf[1] << 16) | (buf[2] << 8) | buf[3]) >>> 0, buf.length, 256)
    for (let i = 8; i + 4 <= taille; i += 4) {
      if (i === 12) continue // version mineure
      const marque = ascii(buf, i, i + 4)
      if (marque === 'avif' || marque === 'avis') return 'avif'
    }
  }
  return null
}

/** Vrai si le contenu ressemble à un SVG (ou à du XML) : refusé avec un message clair. */
export function ressembleSvg(buf: Uint8Array): boolean {
  const debut = new TextDecoder('utf-8', { fatal: false }).decode(buf.subarray(0, 512)).trimStart().toLowerCase()
  return debut.startsWith('<?xml') || debut.startsWith('<svg') || debut.includes('<svg')
}

export class ErreurMedia extends Error {
  constructor(
    message: string,
    readonly code: 'unsupported_type' | 'svg_refused' | 'too_large' | 'invalid_image' | 'busy',
  ) {
    super(message)
  }
}

/**
 * File d'attente à un seul traitement : les tâches passent une par une, dans
 * l'ordre d'arrivée. Au-delà de `attentesMax` tâches en attente, refus
 * immédiat (ErreurMedia « busy ») plutôt qu'une file sans fin.
 */
export class FileTraitements {
  private occupe = false
  private attentes: (() => void)[] = []

  constructor(private readonly attentesMax: number) {}

  async executer<T>(tache: () => Promise<T>): Promise<T> {
    if (this.occupe) {
      if (this.attentes.length >= this.attentesMax) {
        throw new ErreurMedia("Serveur occupé par d'autres images, réessayez dans quelques secondes", 'busy')
      }
      await new Promise<void>((suite) => this.attentes.push(suite))
    }
    this.occupe = true
    try {
      return await tache()
    } finally {
      const suivante = this.attentes.shift()
      // Le tour passe directement à la tâche suivante (aucune ne double la file).
      if (suivante) suivante()
      else this.occupe = false
    }
  }
}

/** File du processus : un seul traitement d'image à la fois. */
const fileImages = new FileTraitements(ATTENTES_MAX_IMAGES)

export interface MediaTraite {
  fileName: string
  sourceFormat: FormatImage
  width: number
  height: number
  size: number
}

/** Nom aléatoire (128 bits). */
const nomAleatoire = () => randomBytes(16).toString('hex')

const fichiersDuMedia = (fileName: string) => [
  `${fileName}.webp`,
  ...LARGEURS_MEDIA.map((l) => `${fileName}-${l}.webp`),
]

/**
 * Vérifie puis ré-encode une image reçue. Écrit le fichier principal et ses
 * variantes dans `dossier` ; rien n'est laissé sur le disque en cas d'échec.
 */
export async function traiterImage(buf: Uint8Array, dossier: string, tailleMax: number): Promise<MediaTraite> {
  if (buf.length > tailleMax) {
    throw new ErreurMedia(`Fichier trop volumineux (${Math.ceil(tailleMax / 1024 / 1024)} Mo au plus)`, 'too_large')
  }
  const format = detecterFormat(buf)
  if (!format) {
    if (ressembleSvg(buf)) throw new ErreurMedia('Les images SVG ne sont pas acceptées', 'svg_refused')
    throw new ErreurMedia('Format non accepté : JPEG, PNG, WebP, AVIF ou GIF', 'unsupported_type')
  }
  return fileImages.executer(() => encoder(buf, format, dossier))
}

async function encoder(buf: Uint8Array, format: FormatImage, dossier: string): Promise<MediaTraite> {
  let meta: Metadata
  try {
    meta = await sharp(buf, { limitInputPixels: PIXELS_MAX, failOn: 'error' }).metadata()
  } catch (err) {
    if (estDepassementPixels(err)) throw new ErreurMedia(MESSAGE_TROP_DE_PIXELS, 'too_large')
    throw new ErreurMedia('Image illisible ou corrompue', 'invalid_image')
  }
  // Dimensions lues dans l'en-tête, avant tout décodage.
  if (meta.width && meta.height && meta.width * meta.height > PIXELS_MAX) {
    throw new ErreurMedia(MESSAGE_TROP_DE_PIXELS, 'too_large')
  }
  // Défense en profondeur : le décodeur doit confirmer le format annoncé par la signature.
  const attendu = format === 'avif' ? 'heif' : format
  if (meta.format !== attendu || !meta.width || !meta.height) {
    throw new ErreurMedia('Image illisible ou corrompue', 'invalid_image')
  }

  await fs.mkdir(dossier, { recursive: true })
  const fileName = nomAleatoire()
  const ecrits: string[] = []
  try {
    // Première image seulement pour un GIF animé ; orientation EXIF appliquée.
    const base = sharp(buf, { limitInputPixels: PIXELS_MAX, failOn: 'error', animated: false }).rotate()
    const largeurs: [string, number][] = [
      [`${fileName}.webp`, LARGEUR_MAX],
      ...LARGEURS_MEDIA.map((l): [string, number] => [`${fileName}-${l}.webp`, l]),
    ]
    let principal: OutputInfo | null = null
    for (const [nom, largeur] of largeurs) {
      const chemin = path.join(dossier, nom)
      const info = await base
        .clone()
        .resize({ width: largeur, withoutEnlargement: true })
        .webp({ quality: 82 })
        .toFile(chemin)
      ecrits.push(chemin)
      principal ??= info
    }
    return {
      fileName,
      sourceFormat: format,
      width: principal!.width,
      height: principal!.height,
      size: principal!.size,
    }
  } catch (err) {
    await Promise.all(ecrits.map((f) => fs.rm(f, { force: true })))
    if (err instanceof ErreurMedia) throw err
    if (estDepassementPixels(err)) throw new ErreurMedia(MESSAGE_TROP_DE_PIXELS, 'too_large')
    throw new ErreurMedia('Image illisible ou corrompue', 'invalid_image')
  }
}

/** Supprime les fichiers d'un média (absents ignorés). */
export async function supprimerFichiers(dossier: string, fileName: string): Promise<void> {
  await Promise.all(fichiersDuMedia(fileName).map((f) => fs.rm(path.join(dossier, f), { force: true })))
}
