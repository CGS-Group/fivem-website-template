// Schémas de validation du règlement (repris de l'ancien CMS).
import { z } from 'zod'
import { TiptapDocSchema, type TiptapDoc } from '../../src/content/schemas.ts'

/** Document Tiptap : schéma partagé avec le contenu du site (src/content/schemas.ts). */
export { TiptapDocSchema, type TiptapDoc }
/** Slug d'URL : minuscules, chiffres, tirets. */
const SlugSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'slug invalide (a-z, 0-9, tirets)')

const IdSchema = z.string().min(1).max(64)

// ─── Catégories ──────────────────────────────────────────────────────────────

export const RegulationCategoryCreateSchema = z.object({
  slug: SlugSchema,
  title: z.string().trim().min(1).max(120),
  icon: z
    .string()
    .max(48)
    .regex(/^[a-z0-9-]*$/, 'nom d\'icône Lucide attendu (kebab-case)')
    .optional()
    .nullable(),
  order: z.number().int().min(0).optional(),
})

export const RegulationCategoryUpdateSchema = RegulationCategoryCreateSchema.partial()

// ─── Pages ───────────────────────────────────────────────────────────────────

export const RegulationPageCreateSchema = z.object({
  categoryId: IdSchema,
  slug: SlugSchema,
  title: z.string().trim().min(1).max(200),
  excerpt: z.string().max(500).optional().nullable(),
  content: TiptapDocSchema.optional(),
  order: z.number().int().min(0).optional(),
  published: z.boolean().optional(),
})

export const RegulationPageUpdateSchema = RegulationPageCreateSchema.partial().extend({
  /** Message libre de l'auteur, stocké sur la révision créée. */
  revisionMessage: z.string().max(200).optional(),
})

// ─── Réordonnancement ────────────────────────────────────────────────────────

/** Pages déplacées au plus en une fois (une transaction : pas de requête géante). */
export const REORDRE_PAGES_MAX = 2000

export const RegulationReorderSchema = z.object({
  categories: z
    .array(
      z.object({
        id: IdSchema,
        order: z.number().int().min(0),
        pages: z.array(z.object({ id: IdSchema, order: z.number().int().min(0) })).max(1000).optional(),
      }),
    )
    .max(500)
    .refine((cats) => cats.reduce((n, c) => n + (c.pages?.length ?? 0), 0) <= REORDRE_PAGES_MAX, {
      message: `${REORDRE_PAGES_MAX} pages au plus`,
    })
    .optional(),
})

// ─── Paramètres ──────────────────────────────────────────────────────────────

export const ParamId = z.object({ id: IdSchema })
export const ParamRevision = z.object({ id: IdSchema, revisionId: IdSchema })
export const ParamSlugs = z.object({ category: SlugSchema, page: SlugSchema })

export const RegulationSearchSchema = z.object({
  q: z.string().trim().min(2).max(120),
  limit: z.coerce.number().int().min(1).max(20).default(10),
})

export const ActivityQuerySchema = z.object({
  entityType: z.enum(['USER', 'SETTINGS', 'CONTENT', 'MEDIA', 'REGULATION_CATEGORY', 'REGULATION_PAGE']).optional(),
  userId: IdSchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
})
