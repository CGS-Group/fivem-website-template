// Statut du serveur FiveM (en ligne, joueurs), interrogé par le serveur Hono
// à la place du navigateur : la page n'appelle que /api/public/server-status,
// la CSP n'autorise plus aucun hôte FiveM et l'API de cfx.re reçoit au plus
// une requête par minute, quel que soit le nombre de visiteurs.
//
// Sécurité : l'hôte est fixe (jamais lu dans une requête ni dans le
// contenu), le code du serveur vient des réglages et doit respecter un motif
// strict, les redirections sont refusées et la réponse est réduite aux trois
// champs affichés.

import { normaliserCodeFivem } from '../src/content/fivem.ts'
import { lireTexteBorne } from './lecture-bornee.ts'

/** Seul hôte interrogé. */
export const HOTE_FIVEM = 'servers-frontend.fivem.net'
const DELAI_FIVEM_MS = 3_000
export const DUREE_CACHE_STATUT_MS = 60_000
/** Taille maximale lue (la réponse liste aussi les joueurs connectés). */
const TAILLE_MAX_REPONSE = 2 * 1024 * 1024

export interface StatutServeur {
  online: boolean
  players: number
  maxPlayers: number
}

export const STATUT_INDISPONIBLE: StatutServeur = Object.freeze({ online: false, players: 0, maxPlayers: 0 })

export interface OptionsStatut {
  fetch?: typeof globalThis.fetch
  delaiMs?: number
  dureeCacheMs?: number
  maintenant?: () => number
}

/** Entier positif raisonnable, 0 sinon. */
function entier(valeur: unknown): number {
  const n = typeof valeur === 'string' ? Number(valeur) : valeur
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 100_000 ? n : 0
}

/** Extrait les champs affichés de la réponse de l'API (null si elle est inexploitable). */
export function lireReponseFivem(json: unknown): StatutServeur | null {
  if (typeof json !== 'object' || json === null) return null
  const data = (json as { Data?: unknown }).Data
  if (typeof data !== 'object' || data === null) return null
  const d = data as Record<string, unknown>
  return { online: true, players: entier(d.clients), maxPlayers: entier(d.sv_maxclients ?? d.svMaxclients) }
}

/**
 * Crée la fonction de statut, avec son cache mémoire (succès comme échec,
 * 60 s par code) et la mise en commun des requêtes simultanées.
 */
export function creerStatutServeur(options: OptionsStatut = {}) {
  const {
    fetch: recuperer = globalThis.fetch,
    delaiMs = DELAI_FIVEM_MS,
    dureeCacheMs = DUREE_CACHE_STATUT_MS,
    maintenant = Date.now,
  } = options
  const cache = new Map<string, { statut: StatutServeur; expire: number }>()
  const enCours = new Map<string, Promise<StatutServeur>>()

  async function interroger(code: string): Promise<StatutServeur> {
    try {
      const res = await recuperer(`https://${HOTE_FIVEM}/api/servers/single/${code}`, {
        signal: AbortSignal.timeout(delaiMs),
        redirect: 'error',
        headers: { accept: 'application/json' },
      })
      if (!res.ok) {
        await res.body?.cancel().catch(() => {})
        return STATUT_INDISPONIBLE
      }
      // Lecture arrêtée dès la limite dépassée, Content-Length annoncé ou non.
      const texte = await lireTexteBorne(res, TAILLE_MAX_REPONSE)
      if (texte === null) return STATUT_INDISPONIBLE
      return lireReponseFivem(JSON.parse(texte)) ?? STATUT_INDISPONIBLE
    } catch {
      // Délai dépassé, réseau, JSON invalide : statut indisponible.
      return STATUT_INDISPONIBLE
    }
  }

  return async function statutServeur(brut: string | null | undefined): Promise<StatutServeur> {
    // Motif partagé avec les réglages (cf. src/content/fivem.ts) ; un code
    // enregistré en majuscules avant la mise en minuscules reste interrogé.
    const code = normaliserCodeFivem(brut)
    if (!code) return STATUT_INDISPONIBLE
    const entree = cache.get(code)
    if (entree && entree.expire > maintenant()) return entree.statut
    let requete = enCours.get(code)
    if (!requete) {
      requete = interroger(code).then((statut) => {
        // Un seul code est configuré à la fois : le cache ne garde que lui.
        cache.clear()
        cache.set(code, { statut, expire: maintenant() + dureeCacheMs })
        enCours.delete(code)
        return statut
      })
      enCours.set(code, requete)
    }
    return requete
  }
}

export type FonctionStatutServeur = ReturnType<typeof creerStatutServeur>
