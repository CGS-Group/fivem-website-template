// Application Hono : un seul processus et un seul port pour le site (rendu
// serveur + fichiers statiques), l'API et la connexion Discord.
import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { etag } from 'hono/etag'
import { serveStatic } from '@hono/node-server/serve-static'
import { getConnInfo } from '@hono/node-server/conninfo'
import type { Db } from './db.ts'
import type { Env } from './env.ts'
import { genererCodeInstallation, type Secrets } from './secrets.ts'
import { HttpError, exigerRole, memeOrigine, validerOuEchouer, type AppEnv, type UtilisateurSession } from './http.ts'
import { cleAdresseIp, LimiteurDebit } from './rate-limit.ts'
import { resoudreSiteUrl } from './site-url.ts'
import { enTetesSecurite } from './security-headers.ts'
import { BASE_AUTH, ENTETE_IP_CLIENT, routeAuthAutorisee, type GestionnaireAuth } from './auth.ts'
import { creerSetup } from './setup.ts'
import { rendrePage, purgerCacheSsr, type SourcesRendu } from './ssr.ts'
import { entreesSitemap, robotsTxt, sitemapXml } from './seo.ts'
import { creerAdresseSite } from './adresse-site.ts'
import { routesReglementPublic } from './routes/reglement-public.ts'
import { routesReglementAdmin } from './routes/reglement-admin.ts'
import { lireSommaire, purgerCachesReglement } from './regulations/cache.ts'
import { ActivityQuerySchema } from './regulations/schemas.ts'
import { log } from './log.ts'
import fs from 'node:fs/promises'
import path from 'node:path'
import { creerServiceContenu, estCleContenu } from './contenu/service.ts'
import { routesContenuAdmin } from './routes/contenu-admin.ts'
import { routesMediasAdmin } from './routes/medias-admin.ts'
import { routesUtilisateursAdmin } from './routes/utilisateurs-admin.ts'
import { routesAdresseAdmin } from './routes/adresse-admin.ts'
import { RE_FICHIER_MEDIA } from './medias.ts'
import { creerSessionTest } from './session-test.ts'
import { donneesStructurees } from './jsonld.ts'
import { compression } from './compression.ts'
import { creerStatutServeur, DUREE_CACHE_STATUT_MS, type FonctionStatutServeur } from './statut-serveur.ts'
import { creerMembresDiscord, DUREE_CACHE_MEMBRES_MS, type FonctionMembresDiscord } from './membres-discord.ts'
import type { AppData } from '../src/app-data.ts'
import type { AdminState, SetupState } from '../src/admin/types.ts'

export interface DependancesApp {
  db: Db
  env: Env
  secrets: Secrets
  auth: GestionnaireAuth
  /** Rendu serveur (gabarit + entry-server). */
  sources: SourcesRendu
  /** Dossier du build client servi tel quel (production) ; null en développement (Vite s'en charge). */
  dossierStatique: string | null
  dev: boolean
  /** Statut du serveur FiveM (tests : fonction simulée). */
  statutServeur?: FonctionStatutServeur
  /** Nombre de membres du Discord (tests : fonction simulée). */
  membresDiscord?: FonctionMembresDiscord
  /** Code du mode secours (cf. setup.ts), affiché dans les journaux par main.ts ; tiré au hasard sinon. */
  codeSecours?: string
}

const TAILLE_MAX_CORPS = 1024 * 1024
/** Fichiers du build jamais servis tels quels : cachés, ou variantes précompressées (.br, .gz, .zst). */
const FICHIER_NON_SERVI = /(?:^|\/)\.|\.(?:br|gz|zst)$/i

/** Adresse ajoutée par le proxy le plus proche (dernière valeur de X-Forwarded-For). */
function ipDuProxy(entete: string | undefined): string | undefined {
  return (
    entete
      ?.split(',')
      .map((v) => v.trim())
      .filter(Boolean)
      .at(-1) || undefined
  )
}

/**
 * Forme canonique d'un chemin de page : minuscules, barres doublées réunies,
 * sans barre finale (sauf « / »), « \\ » encodée. Commence toujours par une
 * seule « / ».
 */
export function cheminCanonique(chemin: string): string {
  const c = `/${chemin}`.toLowerCase().replace(/\\/g, '%5c').replace(/\/{2,}/g, '/')
  return c.length > 1 && c.endsWith('/') ? c.slice(0, -1) : c
}

/** Encode pour un en-tête Location les caractères hors ASCII imprimable (« % » gardé tel quel). */
function encoderChemin(chemin: string): string {
  return Array.from(chemin, (ch) => (/^[\x21-\x7e]$/.test(ch) ? ch : encodeURIComponent(ch))).join('')
}

/** Message affiché après un retour d'erreur de Discord ou de better-auth. */
function messageErreur(c: Context): string | null {
  return c.req.query('erreur') || c.req.query('error') ? 'La connexion avec Discord a échoué. Réessayez.' : null
}

export function creerApp(d: DependancesApp): Hono<AppEnv> {
  const { db, env, auth } = d
  const app = new Hono<AppEnv>()
  const limiteur = new LimiteurDebit()
  const adresse = creerAdresseSite(db, env)
  const setup = creerSetup({ db, env, secrets: d.secrets, auth, limiteur, adresse, codeSecours: d.codeSecours ?? genererCodeInstallation() })
  const contenu = creerServiceContenu(db)
  const sessionTest = creerSessionTest(db, env)
  const dossierMedias = path.join(env.dataDir, 'uploads')
  const statutServeur = d.statutServeur ?? creerStatutServeur()
  const membresDiscord = d.membresDiscord ?? creerMembresDiscord()

  /** Après chaque écriture de contenu : le site public est à jour sans attendre le cache. */
  const apresEcriture = () => {
    contenu.purger()
    purgerCacheSsr()
    purgerCachesReglement()
  }

  // Pendant l'installation, l'adresse du site est déduite de la requête ; une
  // fois l'installation terminée (marqueur définitif), l'adresse enregistrée
  // par l'assistant ou les réglages fait foi (cf. adresse-site.ts).
  let installee = false
  const estInstalle = async () => (installee ||= await setup.installationTerminee().catch(() => false))

  // ─── Contexte de chaque requête ────────────────────────────────────────────
  app.use('*', async (c, next) => {
    c.set(
      'siteUrl',
      resoudreSiteUrl({
        envSiteUrl: env.SITE_URL,
        reglageSiteUrl: env.SITE_URL || !(await estInstalle()) ? null : await adresse.reglage(),
        trustProxy: env.TRUST_PROXY,
        urlRequete: c.req.url,
        entetes: (nom) => c.req.header(nom),
      }),
    )
    let ip: string | undefined
    if (env.TRUST_PROXY) {
      // Dernière adresse de X-Forwarded-For : celle ajoutée par le proxy de
      // confiance. Les précédentes (et X-Real-IP, que certains proxys laissent
      // passer tel quel) peuvent venir du client.
      ip = ipDuProxy(c.req.header('x-forwarded-for')) || c.req.header('x-real-ip')?.trim()
    }
    if (!ip) {
      try {
        ip = getConnInfo(c).remote.address
      } catch {
        /* hors serveur Node (tests) */
      }
    }
    // Clé normalisée (préfixe /64 en IPv6, IPv4 d'une adresse IPv4-mappée) :
    // limites de débit et adresse transmise à better-auth (cf. rate-limit.ts).
    c.set('clientIp', ip ? cleAdresseIp(ip) : 'inconnue')
    let session: Promise<UtilisateurSession | null> | undefined
    const resoudre = async () =>
      (sessionTest ? await sessionTest.session(c) : null) ?? auth.session(c.var.siteUrl, c.req.raw.headers)
    c.set('session', () => (session ??= resoudre()))
    await next()
  })
  app.use('*', enTetesSecurite({ dev: d.dev }))
  app.use('*', compression())

  app.onError((err, c) => {
    if (err instanceof HttpError) {
      return c.json({ error: err.message, code: err.code, details: err.details }, err.status)
    }
    log.error(`${c.req.method} ${c.req.path}`, err)
    return c.json({ error: 'Erreur interne du serveur', code: 'internal_error' }, 500)
  })

  // ─── API ───────────────────────────────────────────────────────────────────
  const limiteCorps = bodyLimit({
    maxSize: TAILLE_MAX_CORPS,
    onError: (c) => c.json({ error: 'Corps de requête trop volumineux', code: 'payload_too_large' }, 413),
  })
  // L'envoi de médias a sa propre limite (UPLOAD_MAX_MB), cf. routes/medias-admin.ts.
  app.use('/api/*', (c, next) =>
    c.req.method === 'POST' && c.req.path === '/api/admin/medias' ? next() : limiteCorps(c, next),
  )
  app.use('/api/*', async (c, next) => {
    await next()
    if (!c.res.headers.has('Cache-Control')) c.res.headers.set('Cache-Control', 'no-store')
  })
  app.use('/api/*', memeOrigine)

  app.get('/api/health', async (c) => {
    const ok = await db.$queryRawUnsafe('SELECT 1').then(
      () => true,
      () => false,
    )
    return c.json({ status: ok ? 'ok' : 'degraded', checks: { db: ok ? 'ok' : 'down' } }, ok ? 200 : 503)
  })

  // better-auth : seules les routes utiles sont exposées. La requête lui est
  // transmise avec l'adresse publique du site et l'IP calculée par le serveur
  // (jamais celle annoncée par le client).
  app.on(['GET', 'POST'], `${BASE_AUTH}/*`, async (c) => {
    if (!routeAuthAutorisee(c.req.method, c.req.path)) return c.json({ error: 'Introuvable', code: 'not_found' }, 404)
    const instance = await auth.instance(c.var.siteUrl)
    const url = new URL(c.req.url)
    const entetes = new Headers(c.req.raw.headers)
    entetes.set(ENTETE_IP_CLIENT, c.var.clientIp)
    const requete = new Request(new URL(url.pathname + url.search, c.var.siteUrl), {
      method: c.req.method,
      headers: entetes,
      body: c.req.method === 'GET' ? undefined : await c.req.arrayBuffer(),
    })
    return instance.handler(requete)
  })

  app.route('/api/public/regulations', routesReglementPublic(db, limiteur))

  // Statut du serveur FiveM affiché par le site (code des réglages, cache 60 s).
  app.get('/api/public/server-status', async (c) => {
    const code = env.FIVEM_SERVER_CODE ?? (await contenu.publies()).reglages.fivem
    const statut = await statutServeur(code)
    c.header('Cache-Control', `public, max-age=${DUREE_CACHE_STATUT_MS / 1000}`)
    return c.json({ online: statut.online, players: statut.players, maxPlayers: statut.maxPlayers })
  })

  // Nombre de membres du Discord (lien d'invitation des réglages, cache 60 s).
  app.get('/api/public/discord-members', async (c) => {
    const members = await membresDiscord((await contenu.publies()).reglages.discord)
    c.header('Cache-Control', `public, max-age=${DUREE_CACHE_MEMBRES_MS / 1000}`)
    return c.json({ members })
  })

  // Contenu publié de sections du site (navigation côté client vers une page
  // dont le contenu n'est pas dans les données initiales).
  app.get('/api/public/contenu', async (c) => {
    const cles = (c.req.query('cles') ?? '').split(',').filter(Boolean)
    if (cles.length === 0 || cles.length > 20 || !cles.every((k) => estCleContenu(k) && k !== 'reglages')) {
      throw new HttpError(422, 'Paramètre « cles » invalide', 'validation_failed')
    }
    const { sections } = await contenu.extrait(cles as Parameters<typeof contenu.extrait>[0])
    return c.json({ sections })
  })

  // Administration : session et rôle EDITOR au minimum pour tout /api/admin
  // (chaque route vérifie en plus son propre rôle), débit limité par compte.
  app.use('/api/admin/*', exigerRole('EDITOR'), async (c, next) => {
    if (c.req.method !== 'GET') {
      const u = await c.var.session()
      const attente = limiteur.consommer(`admin:${u?.id}`, 120, 60)
      if (attente) throw new HttpError(429, `Trop de requêtes, réessayez dans ${attente} s`, 'rate_limited')
    }
    await next()
  })
  app.get('/api/admin/me', exigerRole('EDITOR'), async (c) => c.json({ user: await c.var.session() }))
  app.route('/api/admin/regulations', routesReglementAdmin(db, apresEcriture))
  app.route('/api/admin/contenu', routesContenuAdmin(db, contenu, apresEcriture))
  app.route(
    '/api/admin/medias',
    routesMediasAdmin(db, { dossier: dossierMedias, tailleMax: env.UPLOAD_MAX_MB * 1024 * 1024, limiteur }),
  )
  app.route('/api/admin/utilisateurs', routesUtilisateursAdmin(db, env))
  app.route('/api/admin/adresse', routesAdresseAdmin(db, env, adresse, apresEcriture))
  app.get('/api/admin/activity', exigerRole('ADMIN'), async (c) => {
    const q = validerOuEchouer(ActivityQuerySchema, c.req.query())
    const lignes = await db.activityLog.findMany({
      where: { entityType: q.entityType, userId: q.userId },
      orderBy: { createdAt: 'desc' },
      take: q.limit,
      include: { user: { select: { id: true, name: true, image: true } } },
    })
    return c.json(
      lignes.map(({ user, ...l }) => ({ ...l, user: user ? { id: user.id, displayName: user.name, image: user.image } : null })),
    )
  })

  app.route('/api/setup', setup.api)
  if (sessionTest) app.route('/api/test', sessionTest.routes)
  app.all('/api/*', (c) => c.json({ error: 'Introuvable', code: 'not_found' }, 404))

  // ─── Référencement ─────────────────────────────────────────────────────────
  app.get('/sitemap.xml', async (c) => {
    c.header('Content-Type', 'application/xml; charset=utf-8')
    c.header('Cache-Control', 'public, max-age=3600')
    return c.body(sitemapXml(c.var.siteUrl, await entreesSitemap(db)))
  })
  app.get('/robots.txt', (c) => {
    c.header('Cache-Control', 'public, max-age=3600')
    return c.text(robotsTxt(c.var.siteUrl))
  })

  // ─── Médias téléversés ─────────────────────────────────────────────────────
  // Noms aléatoires et immuables : cache d'un an. Seuls les noms générés par le
  // serveur sont servis (pas de chemin contrôlable), toujours en image/webp.
  app.get('/uploads/:fichier', async (c) => {
    const fichier = c.req.param('fichier')
    if (!RE_FICHIER_MEDIA.test(fichier)) return introuvable(c)
    let contenuFichier: Buffer
    try {
      contenuFichier = await fs.readFile(path.join(dossierMedias, fichier))
    } catch {
      return introuvable(c)
    }
    c.header('Content-Type', 'image/webp')
    c.header('Cache-Control', 'public, max-age=31536000, immutable')
    c.header('X-Content-Type-Options', 'nosniff')
    return c.body(new Uint8Array(contenuFichier))
  })

  // ─── Fichiers statiques du build (production) ──────────────────────────────
  if (d.dossierStatique) {
    const statique = serveStatic<AppEnv>({
      root: d.dossierStatique,
      // Jamais de page d'index : le gabarit index.html n'est servi qu'à travers le rendu serveur.
      index: '\0',
      // Versions .br / .gz produites au build (vite/precompression.ts).
      precompressed: true,
    })
    app.use('*', async (c, next) => {
      // Ni le gabarit (rendu serveur seulement), ni ses variantes compressées,
      // ni les fichiers cachés du build (.vite/manifest.json) : servis seulement
      // à travers le rendu ou la négociation Accept-Encoding.
      if (c.req.path === '/index.html' || FICHIER_NON_SERVI.test(c.req.path)) return next()
      const reponse = await statique(c, next)
      // Fichier trouvé : noms hashés de /assets immuables (un an), autres
      // fichiers (icônes, image de partage) une heure. Posé sur la réponse
      // renvoyée (un en-tête ajouté dans onFound peut ne pas l'atteindre).
      if (reponse instanceof Response) {
        reponse.headers.set(
          'Cache-Control',
          c.req.path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=3600',
        )
      }
      return reponse
    })
  }

  // ─── Pages ─────────────────────────────────────────────────────────────────
  // Adresse canonique : minuscules, sans barre finale ni barres doublées. Le
  // routeur du site ignore la casse et les barres finales : sans cette
  // redirection, « /CGU/ » ou « /cgu// » seraient rendues sous une autre clé
  // et rempliraient le cache des pages (cf. server/securite.test.ts, FIC-1).
  // Redirection 301 relative, sans rendu ; la cible commence toujours par une
  // seule « / » (jamais vers un autre hôte).
  app.use('*', async (c, next) => {
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') return next()
    // Chemin décodé (celui du rendu et de la clé de cache) : « /cg%55 » compte comme « /cgU ».
    const chemin = c.req.path
    if (/^\/(?:api|uploads)(?:\/|$)/i.test(chemin)) return next()
    const canonique = cheminCanonique(chemin)
    if (canonique === chemin) return next()
    c.header('Cache-Control', 'public, max-age=3600')
    return c.redirect(encoderChemin(canonique) + new URL(c.req.url).search, 301)
  })
  // Empreinte (ETag) des pages : une page inchangée est revalidée par un 304
  // sans corps. Enregistré ici, ce middleware ne concerne que les pages.
  app.use('*', etag())
  interface OptionsPage {
    cache: boolean
    status?: number
    admin?: AdminState
    setup?: SetupState
  }

  /** Résolution des images du contenu (images du build : module de rendu, cf. SourcesRendu). */
  const sansImagesDuBuild = (v: string) => (v.startsWith('asset:') ? '' : v)
  const resolveurImages = () => (d.sources.urlImage ? d.sources.urlImage() : Promise.resolve(sansImagesDuBuild))

  async function page(c: Context<AppEnv>, url: string, o: OptionsPage) {
    const contenus = await contenu.publies()
    const urlImage = await resolveurImages()
    const site = { siteUrl: c.var.siteUrl, fivemServerCode: env.FIVEM_SERVER_CODE ?? contenus.reglages.fivem }
    const prive = Boolean(o.admin || o.setup)
    const donnees: AppData = {
      site,
      // Administration : réglages seuls (les écrans lisent l'API).
      contenu: await contenu.pourChemin(prive ? '' : url),
      ...(o.admin ? { admin: o.admin } : {}),
      ...(o.setup ? { setup: o.setup } : {}),
    }
    const rendu = await rendrePage(d.sources, url, donnees, {
      cleCache: o.cache && !d.dev ? `${site.siteUrl}|${site.fivemServerCode}|${url}` : undefined,
      tete: {
        donneesStructurees: prive ? '' : donneesStructurees(site.siteUrl, contenus, url, urlImage),
        favicon: contenus.reglages.favicon ? urlImage(contenus.reglages.favicon) : null,
        css: prive ? d.sources.cssAdmin : undefined,
      },
    })
    c.header('Cache-Control', o.cache ? 'no-cache' : 'no-store')
    return c.html(rendu.html, (o.status ?? rendu.status) as 200)
  }

  /** Page 404 du site (rendu de la route « * »). */
  const introuvable = (c: Context<AppEnv>) => page(c, '/404', { cache: true })

  app.get('/setup', async (c) => {
    // Après l'installation, l'assistant ne rouvre qu'en mode secours (étape Discord seule).
    if ((await setup.installationTerminee()) && !(await setup.modeSecours())) return introuvable(c)
    return page(c, '/setup', { cache: false, setup: await setup.etat(c, messageErreur(c)) })
  })

  async function etatAdmin(c: Context<AppEnv>, view: AdminState['view'], user: UtilisateurSession | null): Promise<AdminState> {
    return {
      view,
      user: user ? { id: user.id, name: user.name, image: user.image, role: user.role } : null,
      discordConfigured: Boolean(await auth.identifiants()),
      setupOpen: !(await setup.installationTerminee()),
      discordSecours: await setup.modeSecours(),
      error: messageErreur(c),
    }
  }

  app.get('/admin/connexion', async (c) => {
    const user = await c.var.session()
    if (user && user.role !== 'USER') return c.redirect('/admin')
    const view = user ? 'forbidden' : 'login'
    return page(c, '/admin/connexion', { cache: false, admin: await etatAdmin(c, view, user), status: user ? 403 : 200 })
  })

  const pageAdmin = async (c: Context<AppEnv>) => {
    const user = await c.var.session()
    if (!user) return c.redirect('/admin/connexion')
    if (user.role === 'USER') {
      return page(c, c.req.path, { cache: false, admin: await etatAdmin(c, 'forbidden', user), status: 403 })
    }
    return page(c, c.req.path, { cache: false, admin: await etatAdmin(c, 'home', user) })
  }
  app.get('/admin', pageAdmin)
  app.get('/admin/*', pageAdmin)

  /**
   * Faux si l'adresse est une page du règlement (/reglement/<catégorie> ou
   * /reglement/<catégorie>/<page>) qui n'existe pas parmi les pages publiées
   * (sommaire en cache) : elle reçoit alors la page 404, rangée dans le petit
   * cache d'erreurs, et une rafale d'adresses inventées ne chasse plus les
   * vraies pages du cache (cf. server/securite.test.ts, FIC-1).
   */
  async function reglementPublie(chemin: string): Promise<boolean> {
    const m = /^\/reglement\/(.+)$/i.exec(chemin)
    if (!m) return true
    const segments = m[1]!.split('/')
    if (segments.at(-1) === '') segments.pop()
    if (segments.length === 0 || segments.length > 2 || segments.some((s) => !s)) return false
    const [categorie, pageReglement] = segments
    const sommaire = await lireSommaire(db)
    return sommaire.some((e) => e.categorySlug === categorie && (pageReglement === undefined || e.slug === pageReglement))
  }

  // Toutes les autres adresses : pages publiques (404 rendue par le site).
  app.get('*', async (c) => {
    if (!(await reglementPublie(c.req.path))) return introuvable(c)
    return page(c, c.req.path, { cache: true })
  })

  return app
}
