// Plugin Vite : variantes responsives des images fournies avec le site
// (src/assets). Pour chaque image, sharp produit des versions AVIF et WebP en
// plusieurs largeurs, rangées dans un cache (node_modules/.cache) pour ne pas
// les ré-encoder à chaque build. Le module virtuel « virtual:images-fournies »
// importe ces fichiers comme des assets ordinaires : Vite leur donne une URL
// hashée (cache immuable) en dev comme en build, client comme serveur.
//
//   import { IMAGES } from 'virtual:images-fournies'
//   IMAGES['hero.webp'] = { largeur, hauteur, src, avif: 'url 640w, …', webp: 'url 640w, …' }
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { Plugin } from 'vite'

const ID_VIRTUEL = 'virtual:images-fournies'
const ID_RESOLU = '\0' + ID_VIRTUEL
const EXTENSIONS = /\.(webp|png|jpe?g)$/i

/** Largeurs candidates ; une image n'est jamais agrandie. */
export const LARGEURS = [160, 320, 640, 960, 1280, 1920, 2560] as const
/** Petites largeurs gardées seulement pour les petites images (logo…). */
const LARGEUR_MIN_PHOTO = 320
const SEUIL_PETITE_IMAGE = 1000
const QUALITE = { avif: 60, webp: 80 } as const
// À changer si les réglages d'encodage changent : invalide le cache.
const VERSION_ENCODAGE = 'v1'

export interface OptionsImages {
  /** Dossier des images fournies. */
  dossier: string
  /** Dossier du cache des variantes. */
  cache: string
}

interface Variante {
  largeur: number
  format: 'avif' | 'webp'
  fichier: string
}

interface ImageTraitee {
  nom: string
  largeur: number
  hauteur: number
  variantes: Variante[]
}

/** Largeurs produites pour une image de largeur `origine`. */
export function largeursPour(origine: number): number[] {
  const min = origine <= SEUIL_PETITE_IMAGE ? 0 : LARGEUR_MIN_PHOTO
  const retenues: number[] = LARGEURS.filter((l) => l < origine && l >= min)
  const max = LARGEURS[LARGEURS.length - 1]
  // La plus grande variante : l'image entière, plafonnée à la plus grande largeur.
  if (origine <= max) retenues.push(origine)
  else if (!retenues.includes(max)) retenues.push(max)
  return retenues
}

/** Exécute `taches` avec au plus `n` en parallèle. */
async function enParallele<T>(taches: (() => Promise<T>)[], n: number): Promise<T[]> {
  const resultats: T[] = new Array(taches.length)
  let suivante = 0
  const ouvriers = Array.from({ length: Math.min(n, taches.length) }, async () => {
    while (suivante < taches.length) {
      const i = suivante++
      resultats[i] = await taches[i]()
    }
  })
  await Promise.all(ouvriers)
  return resultats
}

async function traiterImage(source: string, cache: string): Promise<ImageTraitee> {
  const { default: sharp } = await import('sharp')
  const contenu = fs.readFileSync(source)
  const empreinte = crypto.createHash('sha256').update(VERSION_ENCODAGE).update(contenu).digest('hex').slice(0, 12)
  const nom = path.basename(source)
  const base = nom.replace(EXTENSIONS, '')
  const meta = await sharp(contenu).metadata()
  if (!meta.width || !meta.height) throw new Error(`Dimensions illisibles : ${source}`)
  const variantes: Variante[] = []
  const taches: (() => Promise<void>)[] = []
  for (const largeur of largeursPour(meta.width)) {
    for (const format of ['avif', 'webp'] as const) {
      // Dossier par empreinte : le nom du fichier (donc de l'asset) reste lisible.
      const fichier = path.join(cache, empreinte, `${base}-${largeur}.${format}`)
      variantes.push({ largeur, format, fichier })
      if (fs.existsSync(fichier)) continue
      taches.push(async () => {
        const image = sharp(contenu).resize({ width: largeur, withoutEnlargement: true })
        const sortie =
          format === 'avif'
            ? await image.avif({ quality: QUALITE.avif, effort: 4 }).toBuffer()
            : await image.webp({ quality: QUALITE.webp, effort: 5 }).toBuffer()
        fs.mkdirSync(path.dirname(fichier), { recursive: true })
        // Écriture atomique : un build interrompu ne laisse pas de fichier tronqué.
        fs.writeFileSync(`${fichier}.tmp`, sortie)
        fs.renameSync(`${fichier}.tmp`, fichier)
      })
    }
  }
  await enParallele(taches, 4)
  return { nom, largeur: meta.width, hauteur: meta.height, variantes }
}

/** Code du module virtuel : un import par variante, puis la table des images. */
function genererModule(images: ImageTraitee[]): string {
  const imports: string[] = []
  const entrees: string[] = []
  let n = 0
  for (const img of images) {
    const srcset = { avif: [] as string[], webp: [] as string[] }
    let src = ''
    for (const v of img.variantes) {
      const id = `v${n++}`
      imports.push(`import ${id} from ${JSON.stringify(v.fichier)}`)
      srcset[v.format].push(`\${${id}} ${v.largeur}w`)
      // Repli (src) : la plus grande variante WebP.
      if (v.format === 'webp') src = id
    }
    entrees.push(
      `  ${JSON.stringify(img.nom)}: { largeur: ${img.largeur}, hauteur: ${img.hauteur}, src: ${src}, ` +
        `avif: \`${srcset.avif.join(', ')}\`, webp: \`${srcset.webp.join(', ')}\` },`,
    )
  }
  return `${imports.join('\n')}\nexport const IMAGES = {\n${entrees.join('\n')}\n}\n`
}

export default function imagesResponsives(options: OptionsImages): Plugin {
  let module: Promise<string> | null = null
  const charger = () =>
    (module ??= (async () => {
      const sources = fs
        .readdirSync(options.dossier)
        .filter((f) => EXTENSIONS.test(f))
        .sort()
        .map((f) => path.join(options.dossier, f))
      const debut = Date.now()
      const images: ImageTraitee[] = []
      // Une image à la fois (chacune encode déjà 4 variantes en parallèle).
      for (const s of sources) images.push(await traiterImage(s, options.cache))
      const duree = Date.now() - debut
      if (duree > 2000) console.log(`[images] ${images.length} images préparées en ${(duree / 1000).toFixed(1)} s`)
      return genererModule(images)
    })())

  return {
    name: 'images-responsives',
    resolveId(id) {
      return id === ID_VIRTUEL ? ID_RESOLU : null
    },
    load(id) {
      return id === ID_RESOLU ? charger() : null
    },
    configureServer(serveur) {
      // Développement : une image ajoutée, modifiée ou retirée régénère le module.
      serveur.watcher.add(options.dossier)
      const invalider = (fichier: string) => {
        if (path.dirname(fichier) !== options.dossier || !EXTENSIONS.test(fichier)) return
        module = null
        const mod = serveur.moduleGraph.getModuleById(ID_RESOLU)
        if (mod) serveur.moduleGraph.invalidateModule(mod)
      }
      serveur.watcher.on('add', invalider)
      serveur.watcher.on('change', invalider)
      serveur.watcher.on('unlink', invalider)
    },
  }
}
