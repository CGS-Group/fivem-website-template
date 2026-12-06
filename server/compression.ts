// Compression des réponses texte produites à la volée (pages rendues par le
// serveur, JSON de l'API, sitemap, robots) : brotli si le navigateur
// l'accepte, sinon gzip. Les fichiers du build sont déjà compressés à
// l'avance (vite/precompression.ts) et servis tels quels (serveStatic
// `precompressed`) : ils portent déjà un Content-Encoding et sont ignorés ici.
import { promisify } from 'node:util'
import zlib from 'node:zlib'
import type { MiddlewareHandler } from 'hono'
import { COMPRESSIBLE_CONTENT_TYPE_REGEX } from 'hono/compress'

const brotli = promisify(zlib.brotliCompress)
const gzip = promisify(zlib.gzip)

/** En dessous, la compression ne fait rien gagner. */
const SEUIL_OCTETS = 1024
/** Brotli 5 : bien meilleur que gzip pour un coût par requête modeste. */
const QUALITE_BROTLI = 5

/** Encodage retenu d'après Accept-Encoding (q > 0), brotli d'abord. */
export function choisirEncodage(accept: string | undefined): 'br' | 'gzip' | null {
  if (!accept) return null
  const acceptes = new Map<string, number>()
  for (const partie of accept.split(',')) {
    const [nom, ...params] = partie.trim().toLowerCase().split(';')
    const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='))
    acceptes.set(nom, q ? Number(q.slice(2)) || 0 : 1)
  }
  const accepte = (e: string) => (acceptes.get(e) ?? acceptes.get('*') ?? 0) > 0
  if (accepte('br')) return 'br'
  if (accepte('gzip')) return 'gzip'
  return null
}

export function compression(): MiddlewareHandler {
  return async (c, next) => {
    await next()
    const res = c.res
    const type = res.headers.get('Content-Type')
    const longueur = res.headers.get('Content-Length')
    if (
      !res.body ||
      c.req.method === 'HEAD' ||
      res.status === 204 ||
      res.status === 206 ||
      res.status === 304 ||
      res.headers.has('Content-Encoding') ||
      !type ||
      !COMPRESSIBLE_CONTENT_TYPE_REGEX.test(type) ||
      /(?:^|,)\s*no-transform\s*(?:,|$)/i.test(res.headers.get('Cache-Control') ?? '') ||
      (longueur !== null && Number(longueur) < SEUIL_OCTETS)
    ) {
      return
    }
    const vary = res.headers.get('Vary')
    if (vary !== '*' && !/(?:^|,)\s*accept-encoding\s*(?:,|$)/i.test(vary ?? '')) {
      res.headers.set('Vary', vary ? `${vary}, Accept-Encoding` : 'Accept-Encoding')
    }
    const encodage = choisirEncodage(c.req.header('Accept-Encoding'))
    if (!encodage) return
    const brut = Buffer.from(await res.arrayBuffer())
    if (brut.length < SEUIL_OCTETS) {
      c.res = new Response(brut, res)
      return
    }
    const compresse =
      encodage === 'br'
        ? await brotli(brut, {
            params: {
              [zlib.constants.BROTLI_PARAM_QUALITY]: QUALITE_BROTLI,
              [zlib.constants.BROTLI_PARAM_SIZE_HINT]: brut.length,
            },
          })
        : await gzip(brut, { level: 6 })
    // Hono recopie les en-têtes de l'ancienne réponse lors de l'affectation
    // de c.res : on les ajuste donc après.
    c.res = new Response(new Uint8Array(compresse), res)
    const h = c.res.headers
    h.delete('Content-Length')
    h.set('Content-Encoding', encodage)
    // Le corps envoyé n'est plus celui de l'empreinte : validation faible.
    const etag = h.get('ETag')
    if (etag && !etag.startsWith('W/')) h.set('ETag', `W/${etag}`)
  }
}
