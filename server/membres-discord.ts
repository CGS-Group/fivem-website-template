// Nombre de membres du serveur Discord (compteur de la page d'accueil),
// demandé par le serveur Hono à la place du navigateur : la page n'appelle
// que /api/public/discord-members, la CSP n'autorise plus discord.com et
// l'API de Discord reçoit au plus une requête par minute.
//
// Sécurité : l'hôte est fixe, le code d'invitation est tiré du lien des
// réglages et doit respecter un motif strict, les redirections sont refusées,
// la réponse est lue avec une limite de taille et réduite à un nombre.
import { codeInvitationDiscord } from '../src/content/discord.ts'
import { lireTexteBorne } from './lecture-bornee.ts'

/** Seul hôte interrogé. */
export const HOTE_DISCORD = 'discord.com'
export const DELAI_DISCORD_MS = 3_000
export const DUREE_CACHE_MEMBRES_MS = 60_000
const TAILLE_MAX_REPONSE = 64 * 1024

export interface OptionsMembres {
  fetch?: typeof globalThis.fetch
  delaiMs?: number
  dureeCacheMs?: number
  maintenant?: () => number
}

/** Nombre de membres annoncé par l'API (0 si la réponse est inexploitable). */
export function lireReponseDiscord(json: unknown): number {
  const n = typeof json === 'object' && json !== null ? (json as { approximate_member_count?: unknown }).approximate_member_count : 0
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 100_000_000 ? n : 0
}

/**
 * Crée la fonction qui renvoie le nombre de membres pour un lien
 * d'invitation, avec son cache mémoire (succès comme échec, 60 s) et la mise
 * en commun des requêtes simultanées.
 */
export function creerMembresDiscord(options: OptionsMembres = {}) {
  const {
    fetch: recuperer = globalThis.fetch,
    delaiMs = DELAI_DISCORD_MS,
    dureeCacheMs = DUREE_CACHE_MEMBRES_MS,
    maintenant = Date.now,
  } = options
  const cache = new Map<string, { membres: number; expire: number }>()
  const enCours = new Map<string, Promise<number>>()

  async function interroger(code: string): Promise<number> {
    try {
      const res = await recuperer(`https://${HOTE_DISCORD}/api/v10/invites/${code}?with_counts=true`, {
        signal: AbortSignal.timeout(delaiMs),
        redirect: 'error',
        headers: { accept: 'application/json' },
      })
      if (!res.ok) {
        await res.body?.cancel().catch(() => {})
        return 0
      }
      const texte = await lireTexteBorne(res, TAILLE_MAX_REPONSE)
      return texte === null ? 0 : lireReponseDiscord(JSON.parse(texte))
    } catch {
      // Délai dépassé, réseau, JSON invalide : 0 (même affichage qu'avant).
      return 0
    }
  }

  return async function membresDiscord(lien: string | null | undefined): Promise<number> {
    const code = lien ? codeInvitationDiscord(lien) : null
    if (!code) return 0
    const entree = cache.get(code)
    if (entree && entree.expire > maintenant()) return entree.membres
    let requete = enCours.get(code)
    if (!requete) {
      requete = interroger(code).then((membres) => {
        // Un seul lien est configuré à la fois : le cache ne garde que lui.
        cache.clear()
        cache.set(code, { membres, expire: maintenant() + dureeCacheMs })
        enCours.delete(code)
        return membres
      })
      enCours.set(code, requete)
    }
    return requete
  }
}

export type FonctionMembresDiscord = ReturnType<typeof creerMembresDiscord>
