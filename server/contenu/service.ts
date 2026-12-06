// Contenu publié du site : sections lues en base (version publiée), validées
// par leur schéma, avec repli sur le contenu par défaut. Mis en cache en
// mémoire jusqu'à la prochaine écriture (purge) ou 60 s au plus.
import type { Db } from '../db.ts'
import { log } from '../log.ts'
import { assainirDocument } from '../regulations/sanitize.ts'
import { SCHEMAS, type CleContenu, type Contenus } from '../../src/content/schemas.ts'
import { DEFAULTS } from '../../src/content/defaults.ts'
import { sectionsPourChemin } from '../../src/content/pages.ts'
import type { ContenuPage } from '../../src/content/contexte.tsx'

export const CLES_CONTENU = Object.keys(SCHEMAS) as CleContenu[]
const DUREE_CACHE_MS = 60_000

export function estCleContenu(v: unknown): v is CleContenu {
  return typeof v === 'string' && Object.hasOwn(SCHEMAS, v)
}

/** Clés des pages légales : leur document est assaini avec le profil « legal ». */
export const CLES_LEGALES = new Set<CleContenu>(['cgu', 'mentions-legales', 'confidentialite'])

const estObjetSimple = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * Complète une valeur enregistrée avec le contenu par défaut, objet par objet
 * (les listes et valeurs simples enregistrées priment). Une section publiée
 * avant l'ajout d'un champ reste ainsi valide.
 */
export function completer(defaut: unknown, valeur: unknown): unknown {
  if (valeur === undefined || valeur === null) return defaut
  if (estObjetSimple(defaut) && estObjetSimple(valeur)) {
    const sortie: Record<string, unknown> = { ...defaut }
    for (const [k, v] of Object.entries(valeur)) sortie[k] = completer(defaut[k], v)
    return sortie
  }
  return valeur
}

export type ResultatValidation<K extends CleContenu> =
  | { ok: true; data: Contenus[K] }
  | { ok: false; issues: { chemin: string; message: string }[] }

/** Valide une valeur pour une section (après complément par les valeurs par défaut) et l'assainit. */
export function validerContenu<K extends CleContenu>(cle: K, valeur: unknown): ResultatValidation<K> {
  const parsed = SCHEMAS[cle].safeParse(completer(DEFAULTS[cle], valeur))
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map((i) => ({ chemin: i.path.join('.'), message: i.message })),
    }
  }
  const data = parsed.data as Contenus[K]
  if (CLES_LEGALES.has(cle)) {
    const page = data as Contenus['cgu']
    return { ok: true, data: { ...page, document: assainirDocument(page.document, 'legal') } as Contenus[K] }
  }
  return { ok: true, data }
}

export function creerServiceContenu(db: Db) {
  let cache: { contenus: Contenus; expire: number } | null = null

  async function charger(): Promise<Contenus> {
    const lignes = await db.contentSection.findMany({ select: { key: true, published: true } })
    const contenus = { ...DEFAULTS } as Record<CleContenu, unknown>
    for (const ligne of lignes) {
      if (!estCleContenu(ligne.key) || ligne.published === null) continue
      const r = validerContenu(ligne.key, ligne.published)
      if (r.ok) contenus[ligne.key] = r.data
      else log.warn(`Contenu « ${ligne.key} » publié invalide, contenu par défaut affiché`, r.issues.slice(0, 3))
    }
    return contenus as Contenus
  }

  return {
    /** Contenu publié de toutes les sections (défauts compris). */
    async publies(): Promise<Contenus> {
      if (!cache || cache.expire <= Date.now()) {
        cache = { contenus: await charger(), expire: Date.now() + DUREE_CACHE_MS }
      }
      return cache.contenus
    },

    /** Réglages et sections demandées. */
    async extrait(cles: readonly CleContenu[]): Promise<ContenuPage> {
      const tout = await this.publies()
      const sections: Record<string, unknown> = {}
      for (const cle of cles) if (cle !== 'reglages') sections[cle] = tout[cle]
      return { reglages: tout.reglages, sections: sections as ContenuPage['sections'] }
    },

    /** Contenu nécessaire à une page publique (cf. src/content/pages.ts). */
    pourChemin(chemin: string): Promise<ContenuPage> {
      return this.extrait(sectionsPourChemin(chemin))
    },

    purger(): void {
      cache = null
    },
  }
}

export type ServiceContenu = ReturnType<typeof creerServiceContenu>
