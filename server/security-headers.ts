// En-têtes de sécurité posés sur toutes les réponses (reprise de l'ancien
// nginx-security-headers.conf). HSTS seulement quand le site est servi en
// HTTPS. En développement, la CSP est omise (le rechargement à chaud de Vite
// injecte des scripts en ligne et ouvre une connexion WebSocket).
//
// Trois politiques (cf. server/securite.test.ts, S6) :
//   - pages publiques (et /setup) : jamais encadrées, cadres limités aux
//     vidéos YouTube du règlement ;
//   - administration (/admin…) : l'aperçu d'une section est une page
//     /admin/apercu/… encadrée par l'éditeur (même origine) ;
//   - API (réponses non HTML de /api) : rien à charger, jamais encadrée.
import type { MiddlewareHandler } from 'hono'
import type { AppEnv } from './http.ts'
import { estHttps } from './site-url.ts'

const YOUTUBE = 'https://www.youtube.com https://www.youtube-nocookie.com'

/**
 * script-src 'self' : aucun script en ligne n'existe (le gabarit ne charge
 * que des modules du build) ; les blocs JSON-LD et les données de la page
 * (type application/json) ne sont pas exécutés, d'où l'absence de nonce.
 * style-src 'unsafe-inline' : attributs style de React (couleurs du contenu,
 * animations). img-src : avatars Discord. connect-src 'self' : le statut
 * FiveM et le nombre de membres Discord passent par le serveur du site.
 */
function politique(frameSrc: string, frameAncestors: string): string {
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    "img-src 'self' data: blob: https://cdn.discordapp.com",
    "connect-src 'self'",
    `frame-src ${frameSrc}`,
    "media-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    `frame-ancestors ${frameAncestors}`,
  ].join('; ')
}

export const CSP = politique(YOUTUBE, "'none'")
export const CSP_ADMIN = politique(`'self' ${YOUTUBE}`, "'self'")
export const CSP_API = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"

const estAdmin = (chemin: string) => chemin === '/admin' || chemin.startsWith('/admin/')

export function enTetesSecurite({ dev }: { dev: boolean }): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    await next()
    const h = c.res.headers
    const chemin = c.req.path
    const admin = estAdmin(chemin)
    const api = chemin.startsWith('/api/') && !/^text\/html\b/i.test(h.get('content-type') ?? '')
    h.set('X-Frame-Options', admin ? 'SAMEORIGIN' : 'DENY')
    h.set('X-Content-Type-Options', 'nosniff')
    // Auditeur XSS des anciens navigateurs : désactivé (recommandation OWASP avec une CSP).
    h.set('X-XSS-Protection', '0')
    h.set('Referrer-Policy', 'strict-origin-when-cross-origin')
    if (!dev) h.set('Content-Security-Policy', api ? CSP_API : admin ? CSP_ADMIN : CSP)
    h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()')
    h.set('Cross-Origin-Opener-Policy', 'same-origin')
    h.set('Cross-Origin-Resource-Policy', 'same-site')
    h.set('X-Permitted-Cross-Domain-Policies', 'none')
    if (estHttps(c.var.siteUrl)) {
      // Ni includeSubDomains ni preload par défaut : ce sont des engagements
      // sur tout le domaine que seul l'exploitant peut prendre (à ajouter
      // dans son proxy s'il le souhaite).
      h.set('Strict-Transport-Security', 'max-age=31536000')
    }
  }
}
