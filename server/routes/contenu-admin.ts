// Administration du contenu du site : brouillon, publication, révisions et
// restauration, section par section. Autorisation dans chaque route :
// EDITOR pour les sections et pages légales, ADMIN pour les réglages.
// Chaque écriture est validée par le schéma de la section, journalisée, et la
// publication purge les caches (le site est à jour immédiatement).
import { Hono, type Context } from 'hono'
import { z } from 'zod'
import { Prisma, type Db } from '../db.ts'
import { journaliser } from '../audit.ts'
import { HttpError, exigerRole, lireCorps, nonTrouve, utilisateur, validerOuEchouer, type AppEnv } from '../http.ts'
import { aLeRole } from '../roles.ts'
import { CLES_CONTENU, estCleContenu, validerContenu, type ServiceContenu } from '../contenu/service.ts'
import { champs, SCHEMAS, type CleContenu } from '../../src/content/schemas.ts'
import { DEFAULTS } from '../../src/content/defaults.ts'

/** Révisions gardées par section (les plus anciennes sont supprimées). */
export const REVISIONS_MAX = 50

const CorpsBrouillon = z.object({ data: z.unknown() })
const CorpsPublication = z.object({ data: z.unknown(), message: z.string().trim().max(200).optional() })
const ParamRevision = z.object({ cle: z.string(), id: z.string().min(1).max(64) })

type Auteur = { id: string; name: string; image: string | null } | null
const auteur = (u: Auteur) => (u ? { id: u.id, nom: u.name, image: u.image } : null)
const SELECT_AUTEUR = { select: { id: true, name: true, image: true } } as const

export const libelleSection = (cle: CleContenu) => champs.get(SCHEMAS[cle])?.label ?? cle

/** Rôle minimum pour lire et modifier une section. */
export const roleSection = (cle: CleContenu) => (cle === 'reglages' ? 'ADMIN' : 'EDITOR')

export function routesContenuAdmin(db: Db, service: ServiceContenu, apresEcriture: () => void) {
  const app = new Hono<AppEnv>()

  /** Clé de la route, avec le rôle exigé pour cette section. */
  async function cleAutorisee(c: Context<AppEnv>): Promise<CleContenu> {
    const cle = c.req.param('cle')
    if (!estCleContenu(cle)) throw nonTrouve('Section inconnue')
    const u = await utilisateur(c)
    if (!aLeRole(u.role, roleSection(cle))) throw new HttpError(403, 'Droits insuffisants', 'forbidden')
    return cle
  }

  function valider(cle: CleContenu, data: unknown) {
    const r = validerContenu(cle, data)
    if (!r.ok) throw new HttpError(422, 'Contenu invalide', 'validation_failed', r.issues)
    return r.data
  }

  const journal = (cle: CleContenu, action: 'UPDATED' | 'PUBLISHED' | 'DELETED' | 'RESTORED', userId: string, details?: Record<string, unknown>) =>
    journaliser(db, {
      action,
      entityType: cle === 'reglages' ? 'SETTINGS' : 'CONTENT',
      entityId: cle,
      entityName: libelleSection(cle),
      userId,
      details,
    })

  /** Publie `data` : version publiée, révision, brouillon effacé (transaction). */
  async function publier(cle: CleContenu, data: unknown, userId: string, message: string | null) {
    const maintenant = new Date()
    await db.$transaction(async (tx) => {
      await tx.contentSection.upsert({
        where: { key: cle },
        create: { key: cle, published: data as object, publishedAt: maintenant, publishedById: userId },
        update: {
          published: data as object,
          publishedAt: maintenant,
          publishedById: userId,
          draft: Prisma.DbNull,
          draftUpdatedAt: null,
          draftById: null,
        },
      })
      await tx.contentRevision.create({ data: { sectionKey: cle, data: data as object, message, authorId: userId } })
      const anciennes = await tx.contentRevision.findMany({
        where: { sectionKey: cle },
        orderBy: { createdAt: 'desc' },
        skip: REVISIONS_MAX,
        select: { id: true },
      })
      if (anciennes.length) await tx.contentRevision.deleteMany({ where: { id: { in: anciennes.map((r) => r.id) } } })
    })
    apresEcriture()
  }

  /** État de toutes les sections (tableau de bord), selon les droits du compte. */
  app.get('/', exigerRole('EDITOR'), async (c) => {
    const u = await utilisateur(c)
    const lignes = await db.contentSection.findMany({
      include: { draftBy: SELECT_AUTEUR, publishedBy: SELECT_AUTEUR },
    })
    const parCle = new Map(lignes.map((l) => [l.key, l]))
    return c.json({
      sections: CLES_CONTENU.filter((cle) => aLeRole(u.role, roleSection(cle))).map((cle) => {
        const l = parCle.get(cle)
        return {
          cle,
          libelle: libelleSection(cle),
          brouillon: Boolean(l?.draft),
          brouillonLe: l?.draftUpdatedAt ?? null,
          brouillonPar: auteur(l?.draftBy ?? null),
          publieLe: l?.publishedAt ?? null,
          publiePar: auteur(l?.publishedBy ?? null),
        }
      }),
    })
  })

  app.get('/:cle', exigerRole('EDITOR'), async (c) => {
    const cle = await cleAutorisee(c)
    const l = await db.contentSection.findUnique({
      where: { key: cle },
      include: { draftBy: SELECT_AUTEUR, publishedBy: SELECT_AUTEUR },
    })
    const publie = (await service.publies())[cle]
    let brouillon: unknown = null
    if (l?.draft) {
      const r = validerContenu(cle, l.draft)
      brouillon = r.ok ? r.data : null
    }
    return c.json({
      cle,
      libelle: libelleSection(cle),
      defaut: DEFAULTS[cle],
      publie,
      personnalise: Boolean(l?.published),
      brouillon,
      brouillonLe: l?.draftUpdatedAt ?? null,
      brouillonPar: auteur(l?.draftBy ?? null),
      publieLe: l?.publishedAt ?? null,
      publiePar: auteur(l?.publishedBy ?? null),
    })
  })

  app.put('/:cle/brouillon', exigerRole('EDITOR'), async (c) => {
    const cle = await cleAutorisee(c)
    const u = await utilisateur(c)
    const { data } = await lireCorps(c, CorpsBrouillon)
    const propre = valider(cle, data)
    const maintenant = new Date()
    await db.contentSection.upsert({
      where: { key: cle },
      create: { key: cle, draft: propre as object, draftUpdatedAt: maintenant, draftById: u.id },
      update: { draft: propre as object, draftUpdatedAt: maintenant, draftById: u.id },
    })
    await journal(cle, 'UPDATED', u.id, { brouillon: true })
    return c.json({ ok: true, brouillon: propre, brouillonLe: maintenant })
  })

  app.delete('/:cle/brouillon', exigerRole('EDITOR'), async (c) => {
    const cle = await cleAutorisee(c)
    const u = await utilisateur(c)
    const l = await db.contentSection.findUnique({ where: { key: cle } })
    if (l?.draft) {
      await db.contentSection.update({
        where: { key: cle },
        data: { draft: Prisma.DbNull, draftUpdatedAt: null, draftById: null },
      })
      await journal(cle, 'DELETED', u.id, { brouillon: true })
    }
    return c.json({ ok: true })
  })

  app.post('/:cle/publier', exigerRole('EDITOR'), async (c) => {
    const cle = await cleAutorisee(c)
    const u = await utilisateur(c)
    const { data, message } = await lireCorps(c, CorpsPublication)
    const propre = valider(cle, data)
    await publier(cle, propre, u.id, message || null)
    await journal(cle, 'PUBLISHED', u.id, message ? { message } : undefined)
    return c.json({ ok: true, publie: propre })
  })

  app.get('/:cle/revisions', exigerRole('EDITOR'), async (c) => {
    const cle = await cleAutorisee(c)
    const revisions = await db.contentRevision.findMany({
      where: { sectionKey: cle },
      orderBy: { createdAt: 'desc' },
      select: { id: true, message: true, createdAt: true, author: SELECT_AUTEUR },
    })
    return c.json({ revisions: revisions.map((r) => ({ ...r, author: auteur(r.author) })) })
  })

  app.get('/:cle/revisions/:id', exigerRole('EDITOR'), async (c) => {
    const cle = await cleAutorisee(c)
    const { id } = validerOuEchouer(ParamRevision, c.req.param())
    const r = await db.contentRevision.findFirst({ where: { id, sectionKey: cle }, include: { author: SELECT_AUTEUR } })
    if (!r) throw nonTrouve('Révision introuvable')
    return c.json({ ...r, author: auteur(r.author) })
  })

  /** Restaure une révision : elle est republiée telle quelle (nouvelle révision). */
  app.post('/:cle/revisions/:id/restaurer', exigerRole('EDITOR'), async (c) => {
    const cle = await cleAutorisee(c)
    const u = await utilisateur(c)
    const { id } = validerOuEchouer(ParamRevision, c.req.param())
    const r = await db.contentRevision.findFirst({ where: { id, sectionKey: cle } })
    if (!r) throw nonTrouve('Révision introuvable')
    const propre = valider(cle, r.data)
    const date = r.createdAt.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'UTC' })
    await publier(cle, propre, u.id, `Restauration de la version du ${date} (UTC)`)
    await journal(cle, 'RESTORED', u.id, { revision: id })
    return c.json({ ok: true, publie: propre })
  })

  return app
}
