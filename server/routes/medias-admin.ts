// Bibliothèque de médias : liste, envoi (multipart, un fichier), suppression
// d'un média qu'aucun contenu n'utilise. EDITOR au moins, dans chaque route ;
// débit d'envoi limité par compte ; chaque écriture est journalisée.
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import type { Db } from '../db.ts'
import { journaliser } from '../audit.ts'
import { HttpError, exigerRole, nonTrouve, utilisateur, validerOuEchouer, type AppEnv } from '../http.ts'
import type { LimiteurDebit } from '../rate-limit.ts'
import { ErreurMedia, supprimerFichiers, traiterImage } from '../medias.ts'
import { log } from '../log.ts'

const ParamId = z.object({ id: z.string().min(1).max(64) })
const SELECT_AUTEUR = { select: { id: true, name: true } } as const

export interface OptionsMedias {
  /** Dossier des fichiers (DATA_DIR/uploads). */
  dossier: string
  /** Taille maximale d'un fichier envoyé, en octets. */
  tailleMax: number
  limiteur: LimiteurDebit
}

const urlMedia = (fileName: string) => `/uploads/${fileName}.webp`

/** Adresses de médias citées par le contenu (brouillons et versions publiées). */
async function mediasUtilises(db: Db): Promise<string> {
  const sections = await db.contentSection.findMany({ select: { draft: true, published: true } })
  return sections.map((s) => `${JSON.stringify(s.draft)}${JSON.stringify(s.published)}`).join('\n')
}

export function routesMediasAdmin(db: Db, o: OptionsMedias) {
  const app = new Hono<AppEnv>()

  app.get('/', exigerRole('EDITOR'), async (c) => {
    const [medias, utilises] = await Promise.all([
      db.media.findMany({ orderBy: { createdAt: 'desc' }, take: 500, include: { uploadedBy: SELECT_AUTEUR } }),
      mediasUtilises(db),
    ])
    return c.json({
      tailleMax: o.tailleMax,
      medias: medias.map(({ uploadedBy, ...m }) => ({
        ...m,
        url: urlMedia(m.fileName),
        utilise: utilises.includes(urlMedia(m.fileName)),
        uploadedBy: uploadedBy ? { id: uploadedBy.id, nom: uploadedBy.name } : null,
      })),
    })
  })

  app.post(
    '/',
    exigerRole('EDITOR'),
    async (c, next) => {
      const u = await utilisateur(c)
      const attente = o.limiteur.consommer(`envoi:${u.id}`, 30, 600)
      if (attente) throw new HttpError(429, `Trop d'envois, réessayez dans ${attente} s`, 'rate_limited')
      await next()
    },
    bodyLimit({
      // Le fichier plus l'enveloppe multipart.
      maxSize: o.tailleMax + 64 * 1024,
      onError: (c) =>
        c.json({ error: `Fichier trop volumineux (${Math.ceil(o.tailleMax / 1024 / 1024)} Mo au plus)`, code: 'too_large' }, 413),
    }),
    async (c) => {
      const u = await utilisateur(c)
      if (!/^multipart\/form-data\b/i.test(c.req.header('content-type') ?? '')) {
        throw new HttpError(415, 'Envoi multipart/form-data attendu', 'unsupported_media_type')
      }
      let corps: Record<string, unknown>
      try {
        corps = await c.req.parseBody()
      } catch {
        throw new HttpError(400, 'Envoi illisible', 'invalid_body')
      }
      const fichier = corps.fichier
      if (!(fichier instanceof File)) throw new HttpError(422, 'Champ « fichier » manquant', 'validation_failed')
      if (fichier.size > o.tailleMax) {
        throw new HttpError(413, `Fichier trop volumineux (${Math.ceil(o.tailleMax / 1024 / 1024)} Mo au plus)`, 'too_large')
      }
      let traite
      try {
        traite = await traiterImage(new Uint8Array(await fichier.arrayBuffer()), o.dossier, o.tailleMax)
      } catch (err) {
        if (err instanceof ErreurMedia && err.code === 'busy') {
          // Un seul traitement d'image à la fois (cf. medias.ts) : file pleine.
          // Rien n'a été fait : l'envoi ne compte pas dans le plafond du compte.
          o.limiteur.rendre(`envoi:${u.id}`)
          c.header('Retry-After', '5')
          return c.json({ error: err.message, code: err.code }, 503)
        }
        if (err instanceof ErreurMedia) {
          throw new HttpError(err.code === 'too_large' ? 413 : err.code === 'invalid_image' ? 422 : 415, err.message, err.code)
        }
        throw err
      }
      const nomOrigine = (fichier.name || 'image').replace(/[^\p{L}\p{N} ._()-]/gu, '_').slice(0, 120)
      let media
      try {
        media = await db.media.create({
          data: { ...traite, originalName: nomOrigine, uploadedById: u.id },
        })
      } catch (err) {
        await supprimerFichiers(o.dossier, traite.fileName)
        throw err
      }
      await journaliser(db, {
        action: 'CREATED',
        entityType: 'MEDIA',
        entityId: media.id,
        entityName: nomOrigine,
        userId: u.id,
        details: { format: traite.sourceFormat, largeur: traite.width, hauteur: traite.height },
      })
      return c.json({ ...media, url: urlMedia(media.fileName), utilise: false }, 201)
    },
  )

  app.delete('/:id', exigerRole('EDITOR'), async (c) => {
    const u = await utilisateur(c)
    const { id } = validerOuEchouer(ParamId, c.req.param())
    const media = await db.media.findUnique({ where: { id } })
    if (!media) throw nonTrouve('Média introuvable')
    if ((await mediasUtilises(db)).includes(urlMedia(media.fileName))) {
      throw new HttpError(409, 'Ce média est utilisé par le contenu du site', 'media_in_use')
    }
    await db.media.delete({ where: { id } })
    await supprimerFichiers(o.dossier, media.fileName).catch((err) => log.warn('Fichiers du média non supprimés', err))
    await journaliser(db, {
      action: 'DELETED',
      entityType: 'MEDIA',
      entityId: media.id,
      entityName: media.originalName,
      userId: u.id,
    })
    return c.json({ ok: true })
  })

  return app
}
