// Comptes et rôles : liste des comptes connectés au moins une fois, rôle donné
// à la main. ADMIN au moins ; règles de server/roles.ts (seul un OWNER nomme
// ou retire un ADMIN, le dernier OWNER reste). Chaque changement est journalisé.
//
// Rétrogradation par un propriétaire : elle prend effet même si les rôles du
// serveur Discord mémorisés à la dernière connexion donnaient plus (ils sont
// effacés et seront relus à la prochaine connexion). Un compte listé dans
// ADMIN_DISCORD_IDS ne se rétrograde qu'en le retirant de la variable. Pour un
// autre acteur, une rétrogradation que ces rôles empêcheraient est refusée
// (409). Quand le rôle baisse, les sessions du compte sont fermées.
//
// Suppression d'un compte : propriétaire seul (cf. la route DELETE ci-dessous).
import { Hono } from 'hono'
import { z } from 'zod'
import type { Db } from '../db.ts'
import type { Env } from '../env.ts'
import { journaliser } from '../audit.ts'
import { configRoles } from '../auth.ts'
import { lireRolesEnregistres } from '../discord.ts'
import { HttpError, exigerRole, lireCorps, nonTrouve, utilisateur, validerOuEchouer, type AppEnv } from '../http.ts'
import {
  ROLES,
  normaliserRole,
  rangInferieur,
  refusChangementRole,
  roleApresChangementManuel,
  roleDesSources,
  sourcesConfigurees,
  type Role,
} from '../roles.ts'

const ParamId = z.object({ id: z.string().min(1).max(64) })
const CorpsRole = z.object({ role: z.enum(ROLES.filter((r) => r !== 'USER') as ['OWNER', 'ADMIN', 'EDITOR']).nullable() })

const AVERTISSEMENT_ROLES_DISCORD =
  "Effet immédiat sur les sessions. Le rôle reviendra à sa prochaine connexion s'il a toujours le rôle sur le serveur Discord : pour un retrait durable, retirez le rôle sur Discord."

const INCLURE_COMPTE = {
  accounts: { where: { providerId: 'discord' }, select: { accountId: true, discordRoles: true } },
} as const

export function routesUtilisateursAdmin(db: Db, env: Env) {
  const app = new Hono<AppEnv>()
  const config = configRoles(env)

  const charger = (where?: { id: string }) =>
    db.user.findMany({
      where,
      orderBy: [{ lastLoginAt: 'desc' }, { createdAt: 'desc' }],
      take: 1000,
      include: INCLURE_COMPTE,
    })

  type Ligne = Awaited<ReturnType<typeof charger>>[number]
  const discordIdDe = (u: Ligne) => u.discordId ?? u.accounts[0]?.accountId ?? null
  const calcule = (u: Ligne): Role | null => roleDesSources(discordIdDe(u), lireRolesEnregistres(u.accounts[0]?.discordRoles), config)

  const vue = (u: Ligne) => ({
    id: u.id,
    nom: u.name,
    image: u.image,
    discordId: u.discordId,
    role: normaliserRole(u.role),
    roleManuel: u.manualRole ? normaliserRole(u.manualRole) : null,
    roleCalcule: calcule(u),
    derniereConnexion: u.lastLoginAt,
    creeLe: u.createdAt,
  })

  app.get('/', exigerRole('ADMIN'), async (c) => {
    const lignes = await charger()
    return c.json({ sourcesConfigurees: sourcesConfigurees(config), utilisateurs: lignes.map(vue) })
  })

  app.patch('/:id/role', exigerRole('ADMIN'), async (c) => {
    const acteur = await utilisateur(c)
    const { id } = validerOuEchouer(ParamId, c.req.param())
    const { role: nouveau } = await lireCorps(c, CorpsRole)
    // Lecture, contrôle et écriture dans une même transaction (exclusive, cf.
    // db.ts) : deux changements simultanés ne peuvent pas retirer chacun « un
    // des deux derniers » propriétaires, et le rôle de l'acteur est relu.
    const { avant, resultat, nom, rolesDiscordEffaces } = await db.$transaction(async (tx) => {
      const cible = await tx.user.findUnique({ where: { id }, include: INCLURE_COMPTE })
      const auteur = await tx.user.findUnique({ where: { id: acteur.id }, select: { role: true } })
      if (!cible) throw nonTrouve('Compte introuvable')
      const roleActeur = normaliserRole(auteur?.role)
      const avant = normaliserRole(cible.role)
      let resultat = roleApresChangementManuel(nouveau, calcule(cible))
      let rolesDiscordEffaces = false
      const demande: Role = nouveau ?? 'USER'
      if (roleActeur === 'OWNER' && rangInferieur(demande, resultat) && rangInferieur(demande, avant)) {
        // Rétrogradation explicite que les sources empêcheraient.
        const sansServeur = roleApresChangementManuel(nouveau, roleDesSources(discordIdDe(cible), [], config))
        if (rangInferieur(demande, sansServeur)) {
          throw new HttpError(
            409,
            'Ce compte est administrateur par la variable ADMIN_DISCORD_IDS : retirez son identifiant Discord de la variable, puis redémarrez le serveur, pour le rétrograder.',
            'admin_from_env',
          )
        }
        resultat = sansServeur
        rolesDiscordEffaces = true
      }
      const refus = refusChangementRole({
        acteur: roleActeur,
        cible: avant,
        cibleManuel: cible.manualRole ? normaliserRole(cible.manualRole) : null,
        nouveau,
        resultat,
        nombreOwners: await tx.user.count({ where: { role: 'OWNER' } }),
      })
      if (refus) throw new HttpError(refus.status, refus.message, refus.status === 409 ? 'last_owner' : 'forbidden')
      // Rétrogradation sans effet (rôle tenu des rôles du serveur Discord) par
      // un non-propriétaire : refusée plutôt qu'un succès trompeur.
      if (roleActeur !== 'OWNER' && rangInferieur(demande, resultat) && rangInferieur(demande, avant)) {
        throw new HttpError(
          409,
          'Ce rôle vient des rôles du serveur Discord : seul un propriétaire peut le retirer ici ; sinon, retirez le rôle du membre sur Discord.',
          'role_from_discord',
        )
      }
      await tx.user.update({ where: { id }, data: { manualRole: nouveau, role: resultat } })
      // Rôles du serveur Discord mémorisés : effacés, relus à la prochaine connexion.
      if (rolesDiscordEffaces) await tx.account.updateMany({ where: { userId: id, providerId: 'discord' }, data: { discordRoles: null } })
      // Rôle en baisse : les sessions ouvertes sont fermées (les droits suivent immédiatement).
      if (rangInferieur(resultat, avant)) await tx.session.deleteMany({ where: { userId: id } })
      return { avant, resultat, nom: cible.name, rolesDiscordEffaces }
    })
    await journaliser(db, {
      action: 'ROLE_CHANGED',
      entityType: 'USER',
      entityId: id,
      entityName: nom,
      userId: acteur.id,
      details: { de: avant, vers: resultat, manuel: nouveau, ...(rolesDiscordEffaces ? { rolesDiscordEffaces: true } : {}) },
    })
    const [apres] = await charger({ id })
    // Rétrogradation non durable : les rôles du serveur Discord sont relus à la prochaine connexion.
    return c.json(rolesDiscordEffaces ? { ...vue(apres), avertissement: AVERTISSEMENT_ROLES_DISCORD } : vue(apres))
  })

  // Suppression d'un compte : propriétaire seul, ni soi-même ni un autre
  // propriétaire. Sessions et comptes Discord liés partent en cascade ; les
  // contenus gardent leur historique sans auteur (SET NULL). Le journal garde
  // la trace de la suppression sans le nom du compte, et le nom est retiré des
  // entrées qui le concernaient. Le compte est recréé s'il se reconnecte.
  app.delete('/:id', exigerRole('OWNER'), async (c) => {
    const acteur = await utilisateur(c)
    const { id } = validerOuEchouer(ParamId, c.req.param())
    await db.$transaction(async (tx) => {
      const auteur = await tx.user.findUnique({ where: { id: acteur.id }, select: { role: true } })
      if (normaliserRole(auteur?.role) !== 'OWNER') throw new HttpError(403, 'Réservé au propriétaire', 'forbidden')
      if (id === acteur.id) throw new HttpError(409, 'Vous ne pouvez pas supprimer votre propre compte.', 'own_account')
      const cible = await tx.user.findUnique({ where: { id }, select: { role: true } })
      if (!cible) throw nonTrouve('Compte introuvable')
      if (normaliserRole(cible.role) === 'OWNER') {
        throw new HttpError(409, "Un compte propriétaire ne peut pas être supprimé : retirez-lui d'abord ce rôle.", 'owner_account')
      }
      await tx.user.delete({ where: { id } })
      await tx.activityLog.updateMany({ where: { entityType: 'USER', entityId: id }, data: { entityName: null } })
      await tx.activityLog.create({
        data: { action: 'DELETED', entityType: 'USER', entityId: id, userId: acteur.id, details: { role: normaliserRole(cible.role) } },
      })
    })
    return c.json({ ok: true })
  })

  return app
}
