// Rôles de l'administration et leur attribution.
//
//   OWNER  propriétaire : tout (un seul, désigné par l'assistant /setup)
//   ADMIN  administration complète du contenu et des réglages
//   EDITOR édition du contenu (règlement…)
//   USER   connecté sans aucun droit
//
// Rôle effectif = le plus élevé entre :
//   - le rôle calculé depuis les sources configurées : ADMIN_DISCORD_IDS
//     (liste d'ID Discord → ADMIN) et les rôles d'un serveur Discord
//     (DISCORD_GUILD_ID + DISCORD_ADMIN_ROLE_ID / DISCORD_EDITOR_ROLE_ID, lus
//     avec le scope guilds.members.read à chaque connexion) ;
//   - le rôle donné à la main dans l'administration (User.manualRole).
// Sans aucune source configurée, le rôle effectif est le rôle manuel. Le rôle
// OWNER n'est jamais retiré automatiquement. Le rôle est recalculé à chaque
// connexion et à chaque démarrage du serveur (cf. auth.ts, recalculerRoles) ;
// quand il baisse, les sessions du compte sont fermées.
//
// Changements à la main : ADMIN au moins ; seul un OWNER nomme ou retire un
// ADMIN ou un OWNER ; le dernier OWNER ne peut pas être retiré.

export const ROLES = ['OWNER', 'ADMIN', 'EDITOR', 'USER'] as const
export type Role = (typeof ROLES)[number]

const RANG: Record<Role, number> = { OWNER: 4, ADMIN: 3, EDITOR: 2, USER: 1 }

export function estRole(valeur: unknown): valeur is Role {
  return typeof valeur === 'string' && (ROLES as readonly string[]).includes(valeur)
}

/** Normalise une valeur lue en base : tout ce qui n'est pas un rôle connu devient USER. */
export function normaliserRole(valeur: unknown): Role {
  return estRole(valeur) ? valeur : 'USER'
}

/** Vrai si `actuel` donne au moins les droits de `minimum`. */
export function aLeRole(actuel: unknown, minimum: Role): boolean {
  return RANG[normaliserRole(actuel)] >= RANG[minimum]
}

function max(a: Role, b: Role): Role {
  return RANG[a] >= RANG[b] ? a : b
}

/** Vrai si `a` donne moins de droits que `b`. */
export function rangInferieur(a: Role, b: Role): boolean {
  return RANG[a] < RANG[b]
}

export interface ConfigRoles {
  /** ID Discord promus ADMIN. */
  adminIds: readonly string[]
  /** Rôles lus sur un serveur Discord, si configuré. */
  guild: { adminRoleId?: string; editorRoleId?: string } | null
}

/** Vrai si au moins une source d'attribution automatique est configurée. */
export function sourcesConfigurees(config: ConfigRoles): boolean {
  return config.adminIds.length > 0 || Boolean(config.guild?.adminRoleId || config.guild?.editorRoleId)
}

/**
 * Rôle d'un utilisateur à sa connexion.
 * @param actuel rôle enregistré
 * @param discordId identifiant Discord du compte (source : le compte OAuth)
 * @param rolesDiscord rôles du membre sur le serveur configuré ([] s'il n'en est pas membre)
 */
export function calculerRole(
  actuel: unknown,
  discordId: string,
  rolesDiscord: readonly string[],
  config: ConfigRoles,
  manuel: unknown = null,
): Role {
  if (normaliserRole(actuel) === 'OWNER') return 'OWNER'
  return roleApresChangementManuel(manuel === null ? null : normaliserRole(manuel), roleDesSources(discordId, rolesDiscord, config))
}

/**
 * Vrai si le rôle effectif vient des rôles du serveur Discord : le rôle qu'ils
 * donnent dépasse à la fois le rôle manuel et celui de ADMIN_DISCORD_IDS. Ces
 * rôles ne sont relus qu'à la connexion : la session de ce compte est courte.
 */
export function roleVientDuServeur(
  effectif: Role,
  discordId: string | null,
  rolesDiscord: readonly string[],
  config: ConfigRoles,
  manuel: unknown = null,
): boolean {
  if (effectif === 'OWNER' || !config.guild) return false
  const avecServeur = roleDesSources(discordId, rolesDiscord, config)
  const sansServeur = roleDesSources(discordId, [], config)
  if (!avecServeur || !sansServeur) return false
  return rangInferieur(max(sansServeur, normaliserRole(manuel)), avecServeur)
}

/** Rôle donné par les sources automatiques ; null si aucune n'est configurée. */
export function roleDesSources(
  discordId: string | null,
  rolesDiscord: readonly string[],
  config: ConfigRoles,
): Role | null {
  if (!sourcesConfigurees(config)) return null
  let calcule: Role = 'USER'
  if (discordId && config.adminIds.includes(discordId)) calcule = max(calcule, 'ADMIN')
  if (config.guild) {
    const { adminRoleId, editorRoleId } = config.guild
    if (adminRoleId && rolesDiscord.includes(adminRoleId)) calcule = max(calcule, 'ADMIN')
    if (editorRoleId && rolesDiscord.includes(editorRoleId)) calcule = max(calcule, 'EDITOR')
  }
  return calcule
}

/** Rôle effectif après un changement à la main (le rôle manuel null vaut USER). */
export function roleApresChangementManuel(manuel: Role | null, calcule: Role | null): Role {
  const m = manuel ?? 'USER'
  return calcule ? max(calcule, m) : m
}

export type RefusChangementRole = { status: 403 | 409; message: string }

/**
 * Vérifie qu'un compte `acteur` peut donner le rôle manuel `nouveau` à un
 * compte dont le rôle effectif est `cible` (et le rôle manuel `cibleManuel`).
 * Renvoie null si c'est permis.
 */
export function refusChangementRole(p: {
  acteur: Role
  cible: Role
  cibleManuel: Role | null
  nouveau: Role | null
  /** Rôle effectif qui résulterait du changement. */
  resultat: Role
  nombreOwners: number
}): RefusChangementRole | null {
  if (!aLeRole(p.acteur, 'ADMIN')) return { status: 403, message: 'Droits insuffisants' }
  const sensibles: (Role | null)[] = [p.cible, p.cibleManuel, p.nouveau, p.resultat]
  if (p.acteur !== 'OWNER' && sensibles.some((r) => r === 'ADMIN' || r === 'OWNER')) {
    return { status: 403, message: 'Seul un propriétaire peut nommer ou retirer un administrateur' }
  }
  if (p.cible === 'OWNER' && p.resultat !== 'OWNER' && p.nombreOwners <= 1) {
    return { status: 409, message: 'Impossible de retirer le dernier propriétaire' }
  }
  return null
}

