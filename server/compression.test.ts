import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Hono } from 'hono'
import { choisirEncodage, compression } from './compression.ts'
import { creerApp } from './app.ts'
import { SECRETS_TEST, authSimulee, creerBaseTest, envTest, type sourcesTest } from './test/outils.ts'
import type { Db } from './db.ts'

const LONG = 'Bienvenue au pénitencier. '.repeat(200)

describe('choix de l’encodage', () => {
  it('préfère brotli, se replie sur gzip, respecte q=0', () => {
    expect(choisirEncodage('gzip, deflate, br')).toBe('br')
    expect(choisirEncodage('gzip, deflate')).toBe('gzip')
    expect(choisirEncodage('br;q=0, gzip')).toBe('gzip')
    expect(choisirEncodage('*')).toBe('br')
    expect(choisirEncodage('identity')).toBeNull()
    expect(choisirEncodage(undefined)).toBeNull()
  })
})

describe('middleware de compression', () => {
  const app = new Hono()
  app.use('*', compression())
  app.get('/long', (c) => c.html(LONG))
  app.get('/court', (c) => c.json({ ok: true }))
  app.get('/image', (c) => {
    c.header('Content-Type', 'image/webp')
    return c.body(new Uint8Array(4096))
  })

  it('compresse une page en brotli et le contenu est intact', async () => {
    const res = await app.request('/long', { headers: { 'accept-encoding': 'gzip, br' } })
    expect(res.headers.get('content-encoding')).toBe('br')
    expect(res.headers.get('vary')).toMatch(/accept-encoding/i)
    const corps = Buffer.from(await res.arrayBuffer())
    expect(corps.length).toBeLessThan(Buffer.byteLength(LONG))
    expect(zlib.brotliDecompressSync(corps).toString()).toBe(LONG)
  })

  it('utilise gzip si brotli n’est pas accepté', async () => {
    const res = await app.request('/long', { headers: { 'accept-encoding': 'gzip' } })
    expect(res.headers.get('content-encoding')).toBe('gzip')
    expect(zlib.gunzipSync(Buffer.from(await res.arrayBuffer())).toString()).toBe(LONG)
  })

  it('laisse intacts les petits corps, les images et les clients sans compression', async () => {
    const court = await app.request('/court', { headers: { 'accept-encoding': 'br' } })
    expect(court.headers.get('content-encoding')).toBeNull()
    expect(await court.json()).toEqual({ ok: true })
    const image = await app.request('/image', { headers: { 'accept-encoding': 'br' } })
    expect(image.headers.get('content-encoding')).toBeNull()
    const sans = await app.request('/long')
    expect(sans.headers.get('content-encoding')).toBeNull()
    expect(await sans.text()).toBe(LONG)
  })
})

describe('cache HTTP de l’application', () => {
  let db: Db
  let fermer: () => Promise<void>
  let statique: string
  beforeAll(async () => {
    ;({ db, fermer } = await creerBaseTest())
    statique = fs.mkdtempSync(path.join(os.tmpdir(), 'fwt-statique-'))
    fs.mkdirSync(path.join(statique, 'assets'))
    const js = 'console.log("site");\n'.repeat(100)
    fs.writeFileSync(path.join(statique, 'assets', 'index-abc123.js'), js)
    fs.writeFileSync(path.join(statique, 'assets', 'index-abc123.js.br'), zlib.brotliCompressSync(js))
    fs.writeFileSync(path.join(statique, 'assets', 'index-abc123.js.gz'), zlib.gzipSync(js))
    fs.writeFileSync(path.join(statique, 'robots-statique.txt'), 'x')
  })
  afterAll(async () => {
    await fermer()
    fs.rmSync(statique, { recursive: true, force: true })
  })

  const sources: ReturnType<typeof sourcesTest> = {
    gabarit: async () =>
      `<!doctype html><html lang="fr"><head><meta name="viewport" content="width=device-width" /><title>G</title></head><body><div id="root"></div></body></html>`,
    rendu: async () => async (url) => ({ html: `<title>Page</title><main>${LONG}${url}</main>`, status: url === '/404' ? 404 : 200 }),
  }
  const app = () =>
    creerApp({ db, env: envTest(), secrets: SECRETS_TEST, auth: authSimulee(db), sources, dossierStatique: statique, dev: false })

  it('sert les assets hashés précompressés avec un cache immuable', async () => {
    const res = await app().request('/assets/index-abc123.js', { headers: { 'accept-encoding': 'gzip, deflate, br' } })
    expect(res.status).toBe(200)
    expect(res.headers.get('content-encoding')).toBe('br')
    expect(res.headers.get('content-type')).toMatch(/javascript/)
    expect(res.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
    expect(zlib.brotliDecompressSync(Buffer.from(await res.arrayBuffer())).toString()).toContain('console.log')
  })

  it('fichiers non hashés : une heure ; asset absent : page du site, jamais en cache immuable', async () => {
    const res = await app().request('/robots-statique.txt')
    expect(res.headers.get('cache-control')).toBe('public, max-age=3600')
    const absent = await app().request('/assets/absent-000.js')
    expect(absent.headers.get('content-type')).toMatch(/text\/html/)
    expect(absent.headers.get('cache-control')).toBe('no-cache')
  })

  it('pages : revalidation à chaque visite, ETag et 304 si la page n’a pas changé', async () => {
    const a = app()
    const res = await a.request('/', { headers: { 'accept-encoding': 'br' } })
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-cache')
    expect(res.headers.get('content-encoding')).toBe('br')
    const tag = res.headers.get('etag')
    expect(tag).toMatch(/^W\/"[a-f0-9]+"$/)
    const revalidation = await a.request('/', { headers: { 'accept-encoding': 'br', 'if-none-match': tag! } })
    expect(revalidation.status).toBe(304)
    expect(await revalidation.text()).toBe('')
    expect(revalidation.headers.get('content-security-policy')).toBeTruthy()
  })
})
