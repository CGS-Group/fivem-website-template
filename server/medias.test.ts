// Médias : type contrôlé par la signature réelle, SVG refusé, taille limitée,
// ré-encodage WebP avec variantes, fichiers servis avec un cache long et
// nosniff, suppression refusée tant que le contenu utilise le média.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Db } from './db.ts'
import { appTest, creerBaseTest, creerUtilisateur, envTest, ORIGINE } from './test/outils.ts'
import { detecterFormat, ressembleSvg, traiterImage } from './medias.ts'
import { DEFAULTS } from '../src/content/defaults.ts'

const png = (largeur = 2400, hauteur = 1200) =>
  sharp({ create: { width: largeur, height: hauteur, channels: 3, background: '#ff2266' } }).png().toBuffer()

describe('détection du format', () => {
  it('reconnaît les signatures acceptées', async () => {
    const base = sharp({ create: { width: 8, height: 8, channels: 3, background: '#123456' } })
    expect(detecterFormat(await base.clone().png().toBuffer())).toBe('png')
    expect(detecterFormat(await base.clone().jpeg().toBuffer())).toBe('jpeg')
    expect(detecterFormat(await base.clone().webp().toBuffer())).toBe('webp')
    expect(detecterFormat(await base.clone().gif().toBuffer())).toBe('gif')
    expect(detecterFormat(await base.clone().avif().toBuffer())).toBe('avif')
  })

  it('ignore l\'extension et refuse le reste (SVG, HTML, texte)', () => {
    const svg = Buffer.from('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')
    expect(detecterFormat(svg)).toBeNull()
    expect(ressembleSvg(svg)).toBe(true)
    expect(detecterFormat(Buffer.from('<html><body>x</body></html>'))).toBeNull()
    expect(detecterFormat(Buffer.from([0x89, 0x50]))).toBeNull()
  })

  it('refuse une image dont le contenu ne correspond pas à la signature', async () => {
    const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'fwt-media-'))
    const faux = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('pas une image')])
    await expect(traiterImage(faux, dossier, 1024 * 1024)).rejects.toMatchObject({ code: 'invalid_image' })
    expect(fs.readdirSync(dossier)).toEqual([])
    fs.rmSync(dossier, { recursive: true, force: true })
  })
})

describe('routes des médias', () => {
  let db: Db
  let fermer: () => Promise<void>
  let app: ReturnType<typeof appTest>
  let dataDir: string

  beforeAll(async () => {
    ;({ db, fermer } = await creerBaseTest())
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fwt-data-'))
    app = appTest(db, envTest({ DATA_DIR: dataDir, UPLOAD_MAX_MB: '1' }))
    await creerUtilisateur(db, 2, 'EDITOR')
  })
  afterAll(async () => {
    await fermer()
    fs.rmSync(dataDir, { recursive: true, force: true })
  })

  const envoyer = (contenu: Uint8Array | string, nom = 'image.png', type = 'image/png', u = 'u2') => {
    const form = new FormData()
    form.append('fichier', new File([typeof contenu === 'string' ? contenu : new Uint8Array(contenu)], nom, { type }))
    return app.request('/api/admin/medias', { method: 'POST', headers: { origin: ORIGINE, 'x-test-user': u }, body: form })
  }

  it('envoi d\'un PNG : WebP et variantes écrits, servis avec cache long et nosniff', async () => {
    const res = await envoyer(await png())
    expect(res.status).toBe(201)
    const media = await res.json()
    expect(media.url).toMatch(/^\/uploads\/[a-f0-9]{32}\.webp$/)
    expect(media).toMatchObject({ sourceFormat: 'png', width: 1920, height: 960, originalName: 'image.png' })
    const fichiers = fs.readdirSync(path.join(dataDir, 'uploads')).sort()
    expect(fichiers).toEqual([`${media.fileName}-1280.webp`, `${media.fileName}-640.webp`, `${media.fileName}.webp`].sort())

    const servi = await app.request(media.url)
    expect(servi.status).toBe(200)
    expect(servi.headers.get('content-type')).toBe('image/webp')
    expect(servi.headers.get('cache-control')).toContain('immutable')
    expect(servi.headers.get('x-content-type-options')).toBe('nosniff')
    expect(detecterFormat(new Uint8Array(await servi.arrayBuffer()))).toBe('webp')
    expect((await app.request(media.url.replace('.webp', '-640.webp'))).status).toBe(200)
    expect((await app.request('/uploads/..%2Fapp.db')).status).toBe(404)
    expect((await app.request('/uploads/inconnu.webp')).status).toBe(404)

    const liste = await (await app.request('/api/admin/medias', { headers: { 'x-test-user': 'u2' } })).json()
    expect(liste.medias).toHaveLength(1)
    expect(liste.tailleMax).toBe(1024 * 1024)
  })

  it('SVG refusé (415) même déguisé en PNG', async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>'
    const res = await envoyer(svg, 'logo.png', 'image/png')
    expect(res.status).toBe(415)
    expect((await res.json()).code).toBe('svg_refused')
    expect((await envoyer('<html></html>', 'x.jpg', 'image/jpeg')).status).toBe(415)
  })

  it('fichier trop volumineux (413)', async () => {
    const gros = new Uint8Array(1024 * 1024 + 10)
    gros.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    const res = await envoyer(gros)
    expect(res.status).toBe(413)
    expect(await db.media.count()).toBe(1)
  })

  it('envoi refusé sans multipart, sans fichier, ou depuis une autre origine', async () => {
    const json = await app.request('/api/admin/medias', {
      method: 'POST',
      headers: { origin: ORIGINE, 'x-test-user': 'u2', 'content-type': 'application/json' },
      body: '{}',
    })
    expect(json.status).toBe(415)
    const vide = new FormData()
    vide.append('autre', 'x')
    expect((await app.request('/api/admin/medias', { method: 'POST', headers: { origin: ORIGINE, 'x-test-user': 'u2' }, body: vide })).status).toBe(422)
    const form = new FormData()
    form.append('fichier', new File([new Uint8Array(await png(8, 8))], 'a.png'))
    expect((await app.request('/api/admin/medias', { method: 'POST', headers: { origin: 'https://evil.example', 'x-test-user': 'u2' }, body: form })).status).toBe(403)
  })

  it('suppression refusée tant que le contenu utilise le média, puis fichiers effacés', async () => {
    const [media] = await db.media.findMany()
    const url = `/uploads/${media.fileName}.webp`
    await db.contentSection.create({ data: { key: 'hero', published: { ...DEFAULTS.hero, image: url } } })
    const del = () => app.request(`/api/admin/medias/${media.id}`, { method: 'DELETE', headers: { origin: ORIGINE, 'x-test-user': 'u2' } })
    expect((await del()).status).toBe(409)
    await db.contentSection.delete({ where: { key: 'hero' } })
    expect((await del()).status).toBe(200)
    expect(fs.readdirSync(path.join(dataDir, 'uploads'))).toEqual([])
    const actions = (await db.activityLog.findMany({ orderBy: { createdAt: 'asc' } })).map((l) => `${l.action}:${l.entityType}`)
    expect(actions).toEqual(['CREATED:MEDIA', 'DELETED:MEDIA'])
  })
})
