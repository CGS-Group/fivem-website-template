// Appels à l'API Discord avec le jeton de l'utilisateur (scope
// guilds.members.read) : rôles du membre sur le serveur configuré.
import { log } from './log.ts'

const API = 'https://discord.com/api/v10'
const SNOWFLAKE = /^\d{17,20}$/

/**
 * Rôles du membre sur le serveur `guildId`. [] s'il n'en est pas membre, ou
 * si Discord ne répond pas (aucun droit accordé par défaut).
 */
export async function rolesDuMembre(
  accessToken: string,
  guildId: string,
  fetcher: typeof fetch = fetch,
): Promise<string[]> {
  try {
    const res = await fetcher(`${API}/users/@me/guilds/${guildId}/member`, {
      headers: { authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(5000),
    })
    if (res.status === 404 || res.status === 403) return []
    if (!res.ok) {
      log.warn(`Discord : lecture des rôles impossible (HTTP ${res.status}), aucun rôle retenu`)
      return []
    }
    const membre = (await res.json()) as { roles?: unknown }
    return Array.isArray(membre.roles) ? membre.roles.filter((r): r is string => typeof r === 'string' && SNOWFLAKE.test(r)) : []
  } catch (err) {
    log.warn('Discord : lecture des rôles impossible, aucun rôle retenu', err)
    return []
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
