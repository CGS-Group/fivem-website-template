// Appels à l'API Discord avec le jeton de l'utilisateur (scope
// guilds.members.read) : rôles du membre sur le serveur configuré. Hôte fixe,
// redirections refusées, délai et taille de réponse bornés.
import { log } from './log.ts'
import { lireTexteBorne } from './lecture-bornee.ts'

const API = 'https://discord.com/api/v10'
const SNOWFLAKE = /^\d{17,20}$/
/** Taille maximale de la réponse lue (un membre et ses rôles : quelques Ko). */
const TAILLE_MAX_REPONSE = 64 * 1024

/**
 * Rôles du membre sur le serveur `guildId` : [] s'il n'en est pas membre
 * (404, ou 403 sans accès), null si les rôles n'ont pas pu être lus (Discord
 * indisponible, limite de débit, délai dépassé, réponse invalide) : l'appelant
 * garde alors les rôles déjà connus plutôt que de les effacer.
 */
export async function rolesDuMembre(
  accessToken: string,
  guildId: string,
  fetcher: typeof fetch = fetch,
): Promise<string[] | null> {
  try {
    const res = await fetcher(`${API}/users/@me/guilds/${guildId}/member`, {
      headers: { authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(5000),
      redirect: 'error',
    })
    if (res.status === 404 || res.status === 403) {
      await res.body?.cancel().catch(() => {})
      return []
    }
    if (!res.ok) {
      await res.body?.cancel().catch(() => {})
      log.warn(`Discord : lecture des rôles impossible (HTTP ${res.status}), rôles déjà connus conservés`)
      return null
    }
    const texte = await lireTexteBorne(res, TAILLE_MAX_REPONSE)
    if (texte === null) {
      log.warn('Discord : réponse trop volumineuse pour les rôles du membre, rôles déjà connus conservés')
      return null
    }
    const membre = JSON.parse(texte) as { roles?: unknown }
    return Array.isArray(membre.roles) ? membre.roles.filter((r): r is string => typeof r === 'string' && SNOWFLAKE.test(r)) : []
  } catch (err) {
    log.warn('Discord : lecture des rôles impossible, rôles déjà connus conservés', err)
    return null
  }
}

/** Lit la liste JSON de rôles enregistrée sur le compte. */
export function lireRolesEnregistres(valeur: string | null | undefined): string[] {
  if (!valeur) return []
  try {
    const roles = JSON.parse(valeur) as unknown
    return Array.isArray(roles) ? roles.filter((r): r is string => typeof r === 'string' && SNOWFLAKE.test(r)) : []
  } catch {
    return []
  }
}
