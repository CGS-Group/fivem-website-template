// Comptes et rôles : liste des comptes connectés au moins une fois, rôle donné
// à la main. ADMIN au moins ; règles de server/roles.ts (seul un OWNER nomme
// ou retire un ADMIN, le dernier OWNER reste). Chaque changement est journalisé.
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
  refusChangementRole,
  roleApresChangementManuel,
  roleDesSources,
  sourcesConfigurees,
  type Role,
} from '../roles.ts'

const ParamId = z.object({ id: z.string().min(1).max(64) })
const CorpsRole = z.object({ role: z.enum(ROLES.filter((r) => r !== 'USER') as ['OWNER', 'ADMIN', 'EDITOR']).nullable() })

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
  const calcule = (u: Ligne): Role | null =>
    roleDesSources(u.discordId ?? u.accounts[0]?.accountId ?? null, lireRolesEnregistres(u.accounts[0]?.discordRoles), config)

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
    const { avant, resultat, nom } = await db.$transaction(async (tx) => {
      const cible = await tx.user.findUnique({ where: { id }, include: INCLURE_COMPTE })
      const auteur = await tx.user.findUnique({ where: { id: acteur.id }, select: { role: true } })
      if (!cible) throw nonTrouve('Compte introuvable')
      const avant = normaliserRole(cible.role)
      const resultat = roleApresChangementManuel(nouveau, calcule(cible))
      const refus = refusChangementRole({
        acteur: normaliserRole(auteur?.role),
        cible: avant,
        cibleManuel: cible.manualRole ? normaliserRole(cible.manualRole) : null,
        nouveau,
        resultat,
        nombreOwners: await tx.user.count({ where: { role: 'OWNER' } }),
      })
      if (refus) throw new HttpError(refus.status, refus.message, refus.status === 409 ? 'last_owner' : 'forbidden')
      await tx.user.update({ where: { id }, data: { manualRole: nouveau, role: resultat } })
      // Rôle retiré : les sessions ouvertes sont fermées (les droits suivent immédiatement).
      if (resultat === 'USER' && avant !== 'USER') await tx.session.deleteMany({ where: { userId: id } })
      return { avant, resultat, nom: cible.name }
    })
    await journaliser(db, {
      action: 'ROLE_CHANGED',
      entityType: 'USER',
      entityId: id,
      entityName: nom,
      userId: acteur.id,
      details: { de: avant, vers: resultat, manuel: nouveau },
    })
    const [apres] = await charger({ id })
    return c.json(vue(apres))
  })

  return app
}
