// Adresse publique du site fixée à l'installation : l'assistant /setup
// enregistre l'adresse vue au moment où le code d'installation est validé
// (réglage « site.url »), modifiable ensuite dans les réglages de
// l'administration. SITE_URL (environnement) prime toujours. Une fois
// l'adresse enregistrée, les URL absolues (canonical, sitemap, callback
// Discord, contrôle d'origine) ne dépendent plus de l'en-tête Host.
import type { Db } from './db.ts'
import type { Env } from './env.ts'
import { CLES, ecrireReglage, lireReglageTexte } from './settings.ts'

const DUREE_CACHE_MS = 30_000

/**
 * Origine http(s) normalisée (sans chemin ni barre finale), ou null si la
 * valeur n'est pas une adresse de site acceptable (chemin, requête,
 * identifiants ou autre protocole refusés).
 */
export function normaliserAdresse(valeur: string): string | null {
  let u: URL
  try {
    u = new URL(valeur.trim())
  } catch {
    return null
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
  if (u.username || u.password || u.search || u.hash || (u.pathname !== '/' && u.pathname !== '')) return null
  return u.origin
}

export interface AdresseSite {
  /** Adresse fixée (environnement puis réglage), ou null si aucune (avant l'installation). */
  fixee(): Promise<string | null>
  /** Adresse enregistrée en base (réglage), sans tenir compte de l'environnement. */
  reglage(): Promise<string | null>
  /** Enregistre l'adresse (déjà validée par normaliserAdresse) et met le cache à jour. */
  enregistrer(origine: string): Promise<void>
}

export function creerAdresseSite(db: Db, env: Pick<Env, 'SITE_URL'>): AdresseSite {
  let cache: { valeur: string | null; a: number } | null = null

  async function reglage(): Promise<string | null> {
    if (!cache || Date.now() - cache.a > DUREE_CACHE_MS) {
      const brut = await lireReglageTexte(db, CLES.siteUrl).catch(() => null)
      cache = { valeur: brut ? normaliserAdresse(brut) : null, a: Date.now() }
    }
    return cache.valeur
  }

  return {
    async fixee() {
      return env.SITE_URL ?? (await reglage())
    },
    reglage,
    async enregistrer(origine) {
      await ecrireReglage(db, CLES.siteUrl, origine)
      cache = { valeur: origine, a: Date.now() }
    },
  }
}
