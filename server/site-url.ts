// Adresse publique du site pour une requête : SITE_URL (env) prime, puis le
// réglage enregistré à l'installation (cf. adresse-site.ts ; l'appelant ne le
// passe qu'une fois l'installation terminée), sinon l'adresse déduite de la
// requête (pendant l'installation). Les en-têtes X-Forwarded-Proto /
// X-Forwarded-Host ne sont lus que si TRUST_PROXY=1 (sinon n'importe quel
// client pourrait les falsifier) ; la dernière valeur de chaque en-tête est
// celle du proxy le plus proche.

const HOTE_VALIDE = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*(?::\d{1,5})?$|^\[[0-9a-f:.]+\](?::\d{1,5})?$/

function derniereValeur(entete: string | undefined): string | undefined {
  return entete?.split(',').at(-1)?.trim() || undefined
}

export interface SourceAdresse {
  envSiteUrl?: string
  reglageSiteUrl?: string | null
  trustProxy: boolean
  /** URL de la requête telle que reçue (hôte tiré de l'en-tête Host). */
  urlRequete: string
  entetes: (nom: string) => string | undefined
}

/** Origine publique (sans barre finale), toujours de la forme http(s)://hôte[:port]. */
export function resoudreSiteUrl(src: SourceAdresse): string {
  if (src.envSiteUrl) return src.envSiteUrl
  if (src.reglageSiteUrl) {
    try {
      const u = new URL(src.reglageSiteUrl)
      if (u.protocol === 'http:' || u.protocol === 'https:') return u.origin
    } catch {
      /* réglage invalide : ignoré */
    }
  }
  const url = new URL(src.urlRequete)
  let protocole = url.protocol === 'https:' ? 'https' : 'http'
  let hote = url.host.toLowerCase()
  if (src.trustProxy) {
    const proto = derniereValeur(src.entetes('x-forwarded-proto'))?.toLowerCase()
    if (proto === 'http' || proto === 'https') protocole = proto
    const fwdHote = derniereValeur(src.entetes('x-forwarded-host'))?.toLowerCase()
    if (fwdHote) hote = fwdHote
  }
  if (!HOTE_VALIDE.test(hote)) hote = 'localhost'
  return `${protocole}://${hote}`
}

export function estHttps(siteUrl: string): boolean {
  return siteUrl.startsWith('https://')
}
