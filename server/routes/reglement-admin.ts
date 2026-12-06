// Écritures du règlement (portées de l'ancien CMS) : catégories, pages,
// révisions, restauration, ordre. Autorisation vérifiée dans chaque route :
// EDITOR pour lire et modifier, ADMIN pour supprimer. Chaque écriture est
// journalisée et vide les caches (le site est à jour immédiatement).
import { Hono, type Context } from 'hono'
import { estConflitUnicite, type Db } from '../db.ts'
import { journaliser } from '../audit.ts'
import { HttpError, exigerRole, lireCorps, nonTrouve, utilisateur, validerOuEchouer, type AppEnv } from '../http.ts'
import {
  ParamId,
  ParamRevision,
  RegulationCategoryCreateSchema,
  RegulationCategoryUpdateSchema,
  RegulationPageCreateSchema,
  RegulationPageUpdateSchema,
  RegulationReorderSchema,
  TiptapDocSchema,
} from '../regulations/schemas.ts'
import { assainirDocument } from '../regulations/sanitize.ts'

const conflitSlug = (message = 'Slug déjà utilisé') => new HttpError(409, message, 'slug_conflict')
const DOC_VIDE = { type: 'doc', content: [{ type: 'paragraph', content: [] }] }

type Auteur = { id: string; name: string; image: string | null } | null
/** Forme historique de l'auteur dans les réponses : { id, displayName, image }. */
const auteur = (u: Auteur) => (u ? { id: u.id, displayName: u.name, image: u.image } : null)
const SELECT_AUTEUR = { select: { id: true, name: true, image: true } } as const

function enregistrementIntrouvable(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: unknown }).code === 'P2025'
}

export function routesReglementAdmin(db: Db, apresEcriture: () => void) {
  const app = new Hono<AppEnv>()
  const id = (c: Context<AppEnv>) => validerOuEchouer(ParamId, c.req.param()).id

  /** Arbre complet (brouillons compris). */
  app.get('/', exigerRole('EDITOR'), async (c) => {
    const categories = await db.regulationCategory.findMany({
      orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
      include: {
        pages: {
          orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
          select: {
            id: true,
            slug: true,
            title: true,
            excerpt: true,
            order: true,
            published: true,
            updatedAt: true,
            updatedBy: SELECT_AUTEUR,
          },
        },
      },
    })
    return c.json({
      categories: categories.map((cat) => ({
        ...cat,
        pages: cat.pages.map((p) => ({ ...p, updatedBy: auteur(p.updatedBy) })),
      })),
    })
  })

  // ─── Catégories ────────────────────────────────────────────────────────────

  app.post('/categories', exigerRole('EDITOR'), async (c) => {
    const u = await utilisateur(c)
    const corps = await lireCorps(c, RegulationCategoryCreateSchema)
    if (await db.regulationCategory.findUnique({ where: { slug: corps.slug } })) throw conflitSlug()
    const order =
      corps.order ?? ((await db.regulationCategory.aggregate({ _max: { order: true } }))._max.order ?? -1) + 1
    let categorie
    try {
      categorie = await db.regulationCategory.create({
        data: { slug: corps.slug, title: corps.title, icon: corps.icon ?? null, order },
      })
    } catch (err) {
      // Création concurrente du même slug : 409 plutôt que 500.
      if (estConflitUnicite(err)) throw conflitSlug()
      throw err
    }
    await journaliser(db, {
      action: 'CREATED',
      entityType: 'REGULATION_CATEGORY',
      entityId: categorie.id,
      entityName: categorie.title,
      userId: u.id,
    })
    apresEcriture()
    return c.json(categorie)
  })

  app.patch('/categories/:id', exigerRole('EDITOR'), async (c) => {
    const u = await utilisateur(c)
    const categorieId = id(c)
    const corps = await lireCorps(c, RegulationCategoryUpdateSchema)
    const actuelle = await db.regulationCategory.findUnique({ where: { id: categorieId } })
    if (!actuelle) throw nonTrouve('Catégorie introuvable')
    if (corps.slug && corps.slug !== actuelle.slug && (await db.regulationCategory.findUnique({ where: { slug: corps.slug } }))) {
      throw conflitSlug()
    }
    let modifiee
    try {
      modifiee = await db.regulationCategory.update({
        where: { id: categorieId },
        data: {
          slug: corps.slug ?? undefined,
          title: corps.title ?? undefined,
          icon: corps.icon === undefined ? undefined : corps.icon,
          order: corps.order ?? undefined,
        },
      })
    } catch (err) {
      if (estConflitUnicite(err)) throw conflitSlug()
      throw err
    }
    await journaliser(db, {
      action: 'UPDATED',
      entityType: 'REGULATION_CATEGORY',
      entityId: modifiee.id,
      entityName: modifiee.title,
      userId: u.id,
    })
    apresEcriture()
    return c.json(modifiee)
  })

  /** Suppression d'une catégorie et, en cascade, de ses pages et révisions (ADMIN). */
  app.delete('/categories/:id', exigerRole('ADMIN'), async (c) => {
    const u = await utilisateur(c)
    const categorieId = id(c)
    const actuelle = await db.regulationCategory.findUnique({ where: { id: categorieId } })
    if (!actuelle) throw nonTrouve('Catégorie introuvable')
    await db.regulationCategory.delete({ where: { id: categorieId } })
    await journaliser(db, {
      action: 'DELETED',
      entityType: 'REGULATION_CATEGORY',
      entityId: actuelle.id,
      entityName: actuelle.title,
      userId: u.id,
    })
    apresEcriture()
    return c.json({ ok: true })
  })

  // ─── Pages ─────────────────────────────────────────────────────────────────

  /** Création d'une page (sans révision : elles naissent aux modifications). */
  app.post('/pages', exigerRole('EDITOR'), async (c) => {
    const u = await utilisateur(c)
    const corps = await lireCorps(c, RegulationPageCreateSchema)
    if (!(await db.regulationCategory.findUnique({ where: { id: corps.categoryId } }))) {
      throw new HttpError(404, 'Catégorie introuvable', 'category_not_found')
    }
    const doublon = await db.regulationPage.findUnique({
      where: { categoryId_slug: { categoryId: corps.categoryId, slug: corps.slug } },
    })
    if (doublon) throw conflitSlug('Slug déjà utilisé dans cette catégorie')
    const order =
      corps.order ??
      ((await db.regulationPage.aggregate({ where: { categoryId: corps.categoryId }, _max: { order: true } }))._max
        .order ?? -1) + 1
    let page
    try {
      page = await db.regulationPage.create({
        data: {
          categoryId: corps.categoryId,
          slug: corps.slug,
          title: corps.title,
          excerpt: corps.excerpt ?? null,
          content: (corps.content ? assainirDocument(corps.content) : DOC_VIDE) as object,
          order,
          published: corps.published ?? false,
          updatedById: u.id,
        },
        select: { id: true, slug: true, title: true, categoryId: true, published: true },
      })
    } catch (err) {
      if (estConflitUnicite(err)) throw conflitSlug('Slug déjà utilisé dans cette catégorie')
      throw err
    }
    await journaliser(db, {
      action: 'CREATED',
      entityType: 'REGULATION_PAGE',
      entityId: page.id,
      entityName: page.title,
      userId: u.id,
      details: { categoryId: page.categoryId, slug: page.slug },
    })
    apresEcriture()
    return c.json(page)
  })

  /** Page complète pour l'éditeur (contenu brut compris). */
  app.get('/pages/:id', exigerRole('EDITOR'), async (c) => {
    const page = await db.regulationPage.findUnique({
      where: { id: id(c) },
      include: { category: { select: { id: true, slug: true, title: true } }, updatedBy: SELECT_AUTEUR },
    })
    if (!page) throw nonTrouve('Page introuvable')
    return c.json({ ...page, updatedBy: auteur(page.updatedBy) })
  })

  /**
   * Modification d'une page. Si le titre, le résumé ou le contenu changent,
   * l'état précédent est d'abord copié dans une révision (même transaction).
   */
  app.patch('/pages/:id', exigerRole('EDITOR'), async (c) => {
    const u = await utilisateur(c)
    const pageId = id(c)
    const corps = await lireCorps(c, RegulationPageUpdateSchema)
    const actuelle = await db.regulationPage.findUnique({ where: { id: pageId } })
    if (!actuelle) throw nonTrouve('Page introuvable')

    const categorieCible = corps.categoryId ?? actuelle.categoryId
    const slugCible = corps.slug ?? actuelle.slug
    if (corps.categoryId && corps.categoryId !== actuelle.categoryId) {
      if (!(await db.regulationCategory.findUnique({ where: { id: corps.categoryId } }))) {
        throw new HttpError(404, 'Catégorie introuvable', 'category_not_found')
      }
    }
    if (slugCible !== actuelle.slug || categorieCible !== actuelle.categoryId) {
      const doublon = await db.regulationPage.findUnique({
        where: { categoryId_slug: { categoryId: categorieCible, slug: slugCible } },
      })
      if (doublon && doublon.id !== actuelle.id) throw conflitSlug('Slug déjà utilisé dans cette catégorie')
    }

    const contenu = corps.content === undefined ? undefined : assainirDocument(corps.content)
    const contenuChange = contenu !== undefined && JSON.stringify(contenu) !== JSON.stringify(actuelle.content)
    const titreChange = corps.title !== undefined && corps.title !== actuelle.title
    const resumeChange = corps.excerpt !== undefined && (corps.excerpt ?? null) !== actuelle.excerpt
    const revision = contenuChange || titreChange || resumeChange

    let modifiee
    try {
      modifiee = await db.$transaction(async (tx) => {
        if (revision) {
          await tx.regulationPageRevision.create({
            data: {
              pageId: actuelle.id,
              title: actuelle.title,
              excerpt: actuelle.excerpt,
              content: actuelle.content as object,
              message: corps.revisionMessage ?? null,
              authorId: actuelle.updatedById,
            },
          })
        }
        return tx.regulationPage.update({
          where: { id: actuelle.id },
          data: {
            categoryId: corps.categoryId ?? undefined,
            slug: corps.slug ?? undefined,
            title: corps.title ?? undefined,
            excerpt: corps.excerpt === undefined ? undefined : corps.excerpt,
            content: contenu as object | undefined,
            order: corps.order ?? undefined,
            published: corps.published ?? undefined,
            updatedById: revision ? u.id : undefined,
          },
        })
      })
    } catch (err) {
      if (estConflitUnicite(err)) throw conflitSlug('Slug déjà utilisé dans cette catégorie')
      throw err
    }
    await journaliser(db, {
      action: 'UPDATED',
      entityType: 'REGULATION_PAGE',
      entityId: modifiee.id,
      entityName: modifiee.title,
      userId: u.id,
      details: { snapshot: revision, published: modifiee.published },
    })
    apresEcriture()
    return c.json(modifiee)
  })

  /** Suppression d'une page et de ses révisions (ADMIN). */
  app.delete('/pages/:id', exigerRole('ADMIN'), async (c) => {
    const u = await utilisateur(c)
    const actuelle = await db.regulationPage.findUnique({ where: { id: id(c) } })
    if (!actuelle) throw nonTrouve('Page introuvable')
    await db.regulationPage.delete({ where: { id: actuelle.id } })
    await journaliser(db, {
      action: 'DELETED',
      entityType: 'REGULATION_PAGE',
      entityId: actuelle.id,
      entityName: actuelle.title,
      userId: u.id,
    })
    apresEcriture()
    return c.json({ ok: true })
  })

  // ─── Révisions ─────────────────────────────────────────────────────────────

  /** Historique d'une page (100 dernières, sans le contenu). */
  app.get('/pages/:id/revisions', exigerRole('EDITOR'), async (c) => {
    const pageId = id(c)
    if (!(await db.regulationPage.findUnique({ where: { id: pageId }, select: { id: true } }))) {
      throw nonTrouve('Page introuvable')
    }
    const revisions = await db.regulationPageRevision.findMany({
      where: { pageId },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: { id: true, title: true, excerpt: true, message: true, createdAt: true, author: SELECT_AUTEUR },
    })
    return c.json({ revisions: revisions.map((r) => ({ ...r, author: auteur(r.author) })) })
  })

  app.get('/pages/:id/revisions/:revisionId', exigerRole('EDITOR'), async (c) => {
    const params = validerOuEchouer(ParamRevision, c.req.param())
    const rev = await db.regulationPageRevision.findFirst({
      where: { id: params.revisionId, pageId: params.id },
      include: { author: SELECT_AUTEUR },
    })
    if (!rev) throw nonTrouve('Révision introuvable')
    return c.json({ ...rev, author: auteur(rev.author) })
  })

  /**
   * Restauration : l'état courant est copié dans une nouvelle révision, puis
   * le titre, le résumé et le contenu de la révision choisie le remplacent.
   */
  app.post('/pages/:id/revisions/:revisionId/restore', exigerRole('EDITOR'), async (c) => {
    const u = await utilisateur(c)
    const params = validerOuEchouer(ParamRevision, c.req.param())
    const rev = await db.regulationPageRevision.findFirst({ where: { id: params.revisionId, pageId: params.id } })
    if (!rev) throw nonTrouve('Révision introuvable')
    const page = await db.regulationPage.findUnique({ where: { id: params.id } })
    if (!page) throw nonTrouve('Page introuvable')

    // Une révision peut dater d'avant l'assainissement actuel (import, ancienne
    // version) : son contenu est assaini comme une écriture.
    const doc = TiptapDocSchema.safeParse(rev.content)
    const contenuRestaure = doc.success ? assainirDocument(doc.data) : DOC_VIDE
    const restauree = await db.$transaction(async (tx) => {
      await tx.regulationPageRevision.create({
        data: {
          pageId: page.id,
          title: page.title,
          excerpt: page.excerpt,
          content: page.content as object,
          message: `Avant restauration de la révision du ${rev.createdAt.toISOString()}`,
          authorId: page.updatedById,
        },
      })
      return tx.regulationPage.update({
        where: { id: page.id },
        data: { title: rev.title, excerpt: rev.excerpt, content: contenuRestaure as object, updatedById: u.id },
      })
    })
    await journaliser(db, {
      action: 'RESTORED',
      entityType: 'REGULATION_PAGE',
      entityId: restauree.id,
      entityName: restauree.title,
      userId: u.id,
      details: { restoredFromRevisionId: rev.id, revisionCreatedAt: rev.createdAt.toISOString() },
    })
    apresEcriture()
    return c.json(restauree)
  })

  // ─── Ordre ─────────────────────────────────────────────────────────────────

  /** Nouvel ordre des catégories et des pages (arbre complet, une transaction). */
  app.post('/reorder', exigerRole('EDITOR'), async (c) => {
    const u = await utilisateur(c)
    const corps = await lireCorps(c, RegulationReorderSchema)
    if (!corps.categories?.length) return c.json({ ok: true })
    try {
      await db.$transaction(async (tx) => {
        for (const cat of corps.categories ?? []) {
          await tx.regulationCategory.update({ where: { id: cat.id }, data: { order: cat.order } })
          for (const page of cat.pages ?? []) {
            await tx.regulationPage.update({ where: { id: page.id }, data: { order: page.order, categoryId: cat.id } })
          }
        }
      })
    } catch (err) {
      if (enregistrementIntrouvable(err)) throw nonTrouve('Catégorie ou page introuvable')
      if (estConflitUnicite(err)) throw conflitSlug('Deux pages auraient le même slug dans une catégorie')
      throw err
    }
    await journaliser(db, {
      action: 'UPDATED',
      entityType: 'REGULATION_CATEGORY',
      entityId: 'reorder',
      entityName: 'Ordre du règlement',
      userId: u.id,
    })
    apresEcriture()
    return c.json({ ok: true })
  })

  return app
}
