// Régressions de sécurité : chaque cas (S1, S2…) est couvert par un test.
import { createCipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Db } from './db.ts'
import { creerApp } from './app.ts'
import { creerGestionnaireAuth, recalculerRoles, USAGE_SECRET_DISCORD } from './auth.ts'
import { chiffrer, dechiffrer } from './crypto.ts'
import { loadEnv } from './env.ts'
import { modeSecoursActif } from './setup.ts'
import { rolesDuMembre } from './discord.ts'
import {
  appTest,
  authSimulee,
  creerBaseTest,
  creerUtilisateur,
  entetes,
  envTest,
  idDiscord,
  ORIGINE,
  SECRETS_TEST,
  sourcesTest,
} from './test/outils.ts'
import { CLES, ecrireReglage, lireReglageTexte } from './settings.ts'
import { purgerCacheSsr, tailleCacheSsr, type SourcesRendu } from './ssr.ts'
import { lienValide, ReglagesSchema } from '../src/content/schemas.ts'
import { DEFAULTS } from '../src/content/defaults.ts'
import { creerStatutServeur } from './statut-serveur.ts'
import { normaliserCodeFivem } from '../src/content/fivem.ts'
import { log } from './log.ts'
import { donneesStructurees } from './jsonld.ts'
import type { Contenus } from '../src/content/schemas.ts'
import zlib from 'node:zlib'
import { ATTENTES_MAX_IMAGES, FileTraitements, traiterImage } from './medias.ts'
import { cleAdresseIp, LimiteurDebit } from './rate-limit.ts'
import { chargerSecrets, raisonsSecretTrivial, secretTrivial } from './secrets.ts'
import { avertirSecretNeuf } from './setup.ts'
import { resserrerDroits } from './migrate.ts'
import { planifierPurgeSessions, purgerSessionsExpirees } from './auth.ts'

let db: Db
let fermer: () => Promise<void>

beforeEach(async () => {
  ;({ db, fermer } = await creerBaseTest())
  purgerCacheSsr()
})
afterEach(async () => fermer())

/** Liaison Node simulée : adresse de la socket vue par le serveur. */
const socket = (adresse: string) => ({
  incoming: { socket: { remoteAddress: adresse, remotePort: 1234, remoteFamily: adresse.includes(':') ? 'IPv6' : 'IPv4' } },
})

// ─── S1 : IP du client derrière un proxy ─────────────────────────────────────
describe('S1 — adresse IP du client derrière un proxy (TRUST_PROXY=1)', () => {
  it('changer X-Real-IP ou le début de X-Forwarded-For ne contourne pas la limite d’essais du code', async () => {
    const app = appTest(db, envTest({ TRUST_PROXY: '1' }))
    const statuts: number[] = []
    for (let i = 0; i < 12; i++) {
      const res = await app.request(
        '/api/setup/code',
        {
          method: 'POST',
          headers: entetes(undefined, {
            // Valeurs choisies par le client ; le proxy ajoute l'IP réelle à la fin.
            'x-real-ip': `198.51.100.${i}`,
            'x-forwarded-for': `203.0.113.${i}, 192.0.2.7`,
          }),
          body: JSON.stringify({ code: 'MAUV-AISE' }),
        },
        socket('10.0.0.2'),
      )
      statuts.push(res.status)
    }
    expect(statuts.slice(0, 10)).toEqual(Array(10).fill(403))
    expect(statuts.slice(10)).toEqual([429, 429])
  })
})

// ─── S2 : connexion simulée impossible à ouvrir en production ────────────────
describe('S2 — connexion simulée des tests', () => {
  const connexion = (app: ReturnType<typeof appTest>, adresse: string, extra: Record<string, string> = {}) =>
    app.request('/api/test/connexion?role=OWNER', { headers: extra }, socket(adresse))

  it('NODE_ENV=test sur une interface publique (HOST=0.0.0.0) : route absente', async () => {
    const app = appTest(db, envTest({ NODE_ENV: 'test', HOST: '0.0.0.0' }))
    expect((await connexion(app, '203.0.113.9')).status).toBe(404)
    expect(await db.user.count({ where: { role: 'OWNER' } })).toBe(0)
  })

  it('NODE_ENV=test derrière un proxy local (en-têtes de transfert) : refusée', async () => {
    const app = appTest(db, envTest({ NODE_ENV: 'test', HOST: '127.0.0.1' }))
    expect((await connexion(app, '127.0.0.1', { 'x-forwarded-for': '203.0.113.9' })).status).toBe(404)
    expect((await connexion(app, '127.0.0.1', { forwarded: 'for=203.0.113.9' })).status).toBe(404)
    expect(await db.user.count({ where: { role: 'OWNER' } })).toBe(0)
  })

  it('NODE_ENV=test avec TRUST_PROXY ou une adresse HTTPS : route absente', async () => {
    for (const vars of [{ TRUST_PROXY: '1' }, { SITE_URL: 'https://exemple.test' }] as Record<string, string>[]) {
      const app = appTest(db, envTest({ NODE_ENV: 'test', HOST: '127.0.0.1', ...vars }))
      expect((await connexion(app, '127.0.0.1')).status).toBe(404)
    }
  })

  it('parcours automatisés : boucle locale, sans proxy, la connexion fonctionne', async () => {
    const app = appTest(db, envTest({ NODE_ENV: 'test', HOST: '127.0.0.1' }))
    expect((await connexion(app, '127.0.0.1')).status).toBe(302)
  })
})

// ─── S3 : assistant fermé pour de bon après la désignation ───────────────────
describe('S3 — /setup ne rouvre pas', () => {
  it('propriétaire désigné puis disparu : /api/setup/* reste fermé (404)', async () => {
    const app = appTest(db)
    await creerUtilisateur(db, 1, 'ADMIN')
    await ecrireReglage(db, CLES.setupOwner, 'u1')
    const code = await app.request('/api/setup/code', {
      method: 'POST',
      headers: entetes(),
      body: JSON.stringify({ code: 'ABCD-EFGH' }),
    })
    expect(code.status).toBe(404)
    expect((await app.request('/setup')).status).toBe(404)
  })

  it('deux propriétaires qui se retirent mutuellement en même temps : il en reste un', async () => {
    const app = appTest(db)
    await creerUtilisateur(db, 1, 'OWNER')
    await creerUtilisateur(db, 2, 'OWNER')
    await db.user.updateMany({ data: { manualRole: 'OWNER' } })
    const retirer = (acteur: string, cible: string) =>
      app.request(`/api/admin/utilisateurs/${cible}/role`, {
        method: 'PATCH',
        headers: entetes(acteur),
        body: JSON.stringify({ role: 'EDITOR' }),
      })
    const res = await Promise.all([retirer('u1', 'u2'), retirer('u2', 'u1')])
    // Le second changement est refusé : dernier propriétaire (409) ou acteur
    // déjà retiré entre-temps (403).
    const statuts = res.map((r) => r.status).sort()
    expect(statuts[0]).toBe(200)
    expect([403, 409]).toContain(statuts[1])
    expect(await db.user.count({ where: { role: 'OWNER' } })).toBe(1)
  })
})

// ─── S4 : cache du rendu serveur ─────────────────────────────────────────────
describe('S4 — cache du rendu serveur', () => {
  function sourcesAvec404(compteur: Map<string, number>): SourcesRendu {
    return {
      ...sourcesTest(),
      rendu: async () => async (url) => {
        compteur.set(url, (compteur.get(url) ?? 0) + 1)
        return { html: `<title>${url}</title><main>${url}</main>`, status: url === '/' ? 200 : 404 }
      },
    }
  }

  it('des adresses inexistantes en rafale n’évincent pas les vraies pages du cache', async () => {
    const compteur = new Map<string, number>()
    const app = appTest(db, envTest(), sourcesAvec404(compteur))
    await app.request('/')
    for (let i = 0; i < 600; i++) await app.request(`/inexistante-${i}`)
    await app.request('/')
    expect(compteur.get('/')).toBe(1)
  })
})

// ─── S5 : redirections après connexion ───────────────────────────────────────
describe('S5 — adresse de retour après connexion (callbackURL)', () => {
  let numeroIp = 0
  const identifiants = { DISCORD_CLIENT_ID: idDiscord(7), DISCORD_CLIENT_SECRET: 'c'.repeat(32) }

  it('accepte un chemin du site', async () => {
    const env = envTest(identifiants)
    const app = creerApp({
      db,
      env,
      secrets: SECRETS_TEST,
      auth: creerGestionnaireAuth(db, env, SECRETS_TEST),
      sources: sourcesTest(),
      dossierStatique: null,
      dev: false,
    })
    const res = await app.request(
      '/api/auth/sign-in/social',
      { method: 'POST', headers: entetes(), body: JSON.stringify({ provider: 'discord', callbackURL: '/admin' }) },
      socket(`192.0.2.${++numeroIp}`),
    )
    expect(res.status).toBe(200)
  })

  it('en HTTPS, cookies de connexion __Secure-, Secure, HttpOnly, SameSite=Lax, sans Domain', async () => {
    const env = envTest({ ...identifiants, SITE_URL: 'https://exemple.test' })
    const app = creerApp({
      db,
      env,
      secrets: SECRETS_TEST,
      auth: creerGestionnaireAuth(db, env, SECRETS_TEST),
      sources: sourcesTest(),
      dossierStatique: null,
      dev: false,
    })
    const res = await app.request(
      '/api/auth/sign-in/social',
      {
        method: 'POST',
        headers: entetes(undefined, { origin: 'https://exemple.test' }),
        body: JSON.stringify({ provider: 'discord', callbackURL: '/admin' }),
      },
      socket(`192.0.2.${++numeroIp}`),
    )
    expect(res.status).toBe(200)
    const cookies = res.headers.getSetCookie()
    expect(cookies.length).toBeGreaterThan(0)
    for (const cookie of cookies) {
      expect(cookie).toMatch(/^__Secure-/)
      expect(cookie).toMatch(/;\s*Secure/i)
      expect(cookie).toMatch(/HttpOnly/i)
      expect(cookie).toMatch(/SameSite=Lax/i)
      expect(cookie).not.toMatch(/Domain=/i)
    }
  })

  it.each([
    'https://evil.example/',
    '//evil.example/',
    '/\\evil.example/',
    'javascript:alert(1)',
    'http://localhost.evil.example/',
  ])('refuse %s', async (callbackURL) => {
    const env = envTest(identifiants)
    const app = creerApp({
      db,
      env,
      secrets: SECRETS_TEST,
      auth: creerGestionnaireAuth(db, env, SECRETS_TEST),
      sources: sourcesTest(),
      dossierStatique: null,
      dev: false,
    })
    for (const champ of ['callbackURL', 'errorCallbackURL', 'newUserCallbackURL']) {
      // Une adresse par requête : la limite de débit de better-auth n'interfère pas.
      const res = await app.request(
        '/api/auth/sign-in/social',
        {
          method: 'POST',
          headers: entetes(),
          body: JSON.stringify({ provider: 'discord', callbackURL: '/admin', [champ]: callbackURL }),
        },
        socket(`192.0.2.${++numeroIp}`),
      )
      expect(res.status, `${champ}=${callbackURL}`).toBe(403)
    }
  })
})

// ─── S6 : en-têtes de sécurité ───────────────────────────────────────────────
describe('S6 — en-têtes de sécurité', () => {
  it('pages publiques : aucun cadre de même origine, aucun appel du navigateur vers Discord', async () => {
    const app = appTest(db)
    const csp = (await app.request('/')).headers.get('content-security-policy') ?? ''
    expect(csp).toMatch(/script-src 'self'(;|$)/)
    expect(csp).not.toMatch(/connect-src[^;]*discord\.com/)
    expect(csp).toMatch(/frame-src https:\/\/www\.youtube\.com/)
    expect(csp).not.toMatch(/frame-src[^;]*'self'/)
  })

  it('administration : l’aperçu (même origine) peut être encadré, rien d’autre', async () => {
    await creerUtilisateur(db, 2, 'EDITOR')
    const app = appTest(db)
    const res = await app.request('/admin/contenu/hero', { headers: { 'x-test-user': 'u2' } })
    const csp = res.headers.get('content-security-policy') ?? ''
    expect(csp).toMatch(/frame-src 'self'/)
    expect(csp).toMatch(/frame-ancestors 'self'/)
  })

  it('API : jamais encadrée', async () => {
    const app = appTest(db)
    const res = await app.request('/api/health')
    expect(res.headers.get('content-security-policy')).toMatch(/frame-ancestors 'none'/)
    expect(res.headers.get('x-frame-options')).toBe('DENY')
  })

  it('HSTS seulement en HTTPS, sans « preload » ni sous-domaines imposés', async () => {
    const http = await appTest(db).request('/')
    expect(http.headers.get('strict-transport-security')).toBeNull()
    const https = await appTest(db, envTest({ SITE_URL: 'https://exemple.test' })).request('/')
    expect(https.headers.get('strict-transport-security')).toBe('max-age=31536000')
  })
})

// ─── S7 : nombre de membres Discord servi par le site ────────────────────────
describe('S7 — membres du Discord (/api/public/discord-members)', () => {
  it('le serveur interroge l’hôte fixe de Discord, une fois par minute au plus', async () => {
    const appels: { url: string; init?: RequestInit }[] = []
    const faux = (async (url: string, init?: RequestInit) => {
      appels.push({ url, init })
      return new Response(JSON.stringify({ approximate_member_count: 1234, guild: { id: 'x' } }), {
        headers: { 'content-type': 'application/json' },
      })
    }) as typeof fetch
    const { creerMembresDiscord } = await import('./membres-discord.ts')
    const app = creerApp({
      db,
      env: envTest(),
      secrets: SECRETS_TEST,
      auth: authSimulee(db),
      sources: sourcesTest(),
      dossierStatique: null,
      dev: false,
      membresDiscord: creerMembresDiscord({ fetch: faux }),
    })
    const res = await app.request('/api/public/discord-members')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ members: 1234 })
    expect(res.headers.get('cache-control')).toBe('public, max-age=60')
    await app.request('/api/public/discord-members')
    expect(appels).toHaveLength(1)
    expect(appels[0].url).toBe('https://discord.com/api/v10/invites/brawlingblock?with_counts=true')
    expect(appels[0].init?.redirect).toBe('error')
  })

  it('lien d’invitation invalide ou Discord indisponible : 0 membre, sans appel arbitraire', async () => {
    const { creerMembresDiscord } = await import('./membres-discord.ts')
    const faux = vi.fn(async () => new Response('oups', { status: 500 })) as unknown as typeof fetch
    const membres = creerMembresDiscord({ fetch: faux })
    expect(await membres('https://evil.example/invite/x')).toBe(0)
    expect(await membres('https://discord.gg/../../users/@me')).toBe(0)
    expect(faux).not.toHaveBeenCalled()
    expect(await membres('https://discord.gg/abc')).toBe(0)
  })
})

// ─── S8 : validation du contenu ──────────────────────────────────────────────
describe('S8 — validation du contenu', () => {
  it('un nom de propriété héritée (constructor, __proto__) n’est pas un lien spécial', () => {
    for (const v of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) expect(lienValide(v)).toBe(false)
  })

  it('le code FiveM des réglages suit le format cfx.re', () => {
    const base = DEFAULTS.reglages
    expect(ReglagesSchema.safeParse({ ...base, fivem: 'abc/../x' }).success).toBe(false)
    expect(ReglagesSchema.safeParse({ ...base, fivem: 'abc123' }).success).toBe(true)
  })

  it('restaurer une révision du règlement assainit son contenu', async () => {
    await creerUtilisateur(db, 2, 'EDITOR')
    const app = appTest(db)
    const cat = await db.regulationCategory.create({ data: { slug: 'cat', title: 'Cat' } })
    const page = await db.regulationPage.create({
      data: { categoryId: cat.id, slug: 'p', title: 'P', content: { type: 'doc', content: [] } },
    })
    // Révision héritée (import, ancienne version) jamais passée par l'assainissement.
    const rev = await db.regulationPageRevision.create({
      data: {
        pageId: page.id,
        title: 'P',
        content: {
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: 'x', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] }],
            },
            { type: 'embed', attrs: { src: 'https://evil.example/', provider: 'youtube' } },
          ],
        },
      },
    })
    const res = await app.request(`/api/admin/regulations/pages/${page.id}/revisions/${rev.id}/restore`, {
      method: 'POST',
      headers: entetes('u2'),
      body: '{}',
    })
    expect(res.status).toBe(200)
    const apres = JSON.stringify((await db.regulationPage.findUnique({ where: { id: page.id } }))!.content)
    expect(apres).not.toContain('javascript:')
    expect(apres).not.toContain('evil.example')
  })

  it('réordonner : liste bornée (pas de transaction géante)', async () => {
    await creerUtilisateur(db, 2, 'EDITOR')
    const app = appTest(db)
    const categories = Array.from({ length: 10 }, (_, i) => ({
      id: `c${i}`,
      order: i,
      pages: Array.from({ length: 1000 }, (_, j) => ({ id: `p${j}`, order: j })),
    }))
    const res = await app.request('/api/admin/regulations/reorder', {
      method: 'POST',
      headers: entetes('u2'),
      body: JSON.stringify({ categories }),
    })
    expect(res.status).toBe(422)
  })

  it('JSON profondément imbriqué : refus propre, jamais d’erreur interne', async () => {
    await creerUtilisateur(db, 2, 'EDITOR')
    const app = appTest(db)
    const profond = '['.repeat(200_000) + ']'.repeat(200_000)
    const res = await app.request('/api/admin/contenu/hero/brouillon', {
      method: 'PUT',
      headers: entetes('u2'),
      body: `{"data":${profond}}`,
    })
    expect([400, 422]).toContain(res.status)
  })
})

// ─── S9 : statut FiveM, lecture bornée ───────────────────────────────────────
describe('S9 — statut FiveM : réponse lue avec une limite', () => {
  it('une réponse sans Content-Length n’est pas lue au-delà de la limite', async () => {
    let lus = 0
    const morceau = new Uint8Array(64 * 1024).fill(32)
    const faux = (async () =>
      new Response(
        new ReadableStream({
          pull(ctrl) {
            lus += morceau.length
            if (lus > 50 * 1024 * 1024) ctrl.close()
            else ctrl.enqueue(morceau)
          },
        }),
      )) as unknown as typeof fetch
    const statut = creerStatutServeur({ fetch: faux })
    expect(await statut('abcd12')).toEqual({ online: false, players: 0, maxPlayers: 0 })
    expect(lus).toBeLessThan(3 * 1024 * 1024)
  })
})

// ─── S10 : journaux ──────────────────────────────────────────────────────────
describe('S10 — journaux', () => {
  it('un chemin de requête ne peut pas forger une ligne de journal', () => {
    const sorties: string[] = []
    const espion = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void sorties.push(a.map(String).join(' ')))
    try {
      log.error('GET /x\n[2026-01-01T00:00:00.000Z] INFO  faux message\r\u001b[31m')
    } finally {
      espion.mockRestore()
    }
    expect(sorties.join('')).not.toMatch(/[\n\r\u001b]/)
  })
})

// ─── S11 : fichiers statiques ────────────────────────────────────────────────
describe('S11 — fichiers statiques', () => {
  let dossier: string
  beforeAll(() => {
    dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'fwt-statique-'))
    fs.mkdirSync(path.join(dossier, '.vite'))
    fs.writeFileSync(path.join(dossier, '.vite', 'manifest.json'), '{"secret":true}')
    fs.writeFileSync(path.join(dossier, 'index.html.br'), 'gabarit')
    fs.writeFileSync(path.join(dossier, 'robots-ok.txt'), 'ok')
  })
  afterAll(() => fs.rmSync(dossier, { recursive: true, force: true }))

  it('ni fichiers cachés, ni gabarit précompressé, ni traversée', async () => {
    const app = creerApp({
      db,
      env: envTest(),
      secrets: SECRETS_TEST,
      auth: authSimulee(db),
      sources: sourcesTest(),
      dossierStatique: dossier,
      dev: false,
    })
    expect(await (await app.request('/robots-ok.txt')).text()).toBe('ok')
    for (const chemin of ['/.vite/manifest.json', '/index.html.br', '/%2e%2e/%2e%2e/package.json', '/..%2f..%2fpackage.json']) {
      const res = await app.request(chemin)
      const texte = await res.text()
      expect(texte, chemin).not.toContain('"secret"')
      expect(texte, chemin).not.toBe('gabarit')
      expect(texte, chemin).not.toContain('"name"')
    }
  })
})

// ─── S12 : données structurées et routes d'administration ───────────────────
describe('S12 — régressions', () => {
  it('JSON-LD : une question de la FAQ ne ferme pas le <script>', () => {
    const contenus = { ...DEFAULTS, faq: { ...DEFAULTS.faq, questions: [{ question: '</script><script>alert(1)</script>', reponse: '<!--' }] } } as Contenus
    const html = donneesStructurees('http://localhost', contenus, '/', (v) => v)
    expect(html.match(/<\/script>/g)).toHaveLength(2)
    expect(html).not.toContain('<!--')
  })

  it('chaque route /api/admin est couverte par la matrice d’autorisation (admin.test.ts)', async () => {
    const app = appTest(db)
    const source = fs.readFileSync(path.join(import.meta.dirname, 'admin.test.ts'), 'utf8')
    const routes = app.routes
      .filter((r) => r.path.startsWith('/api/admin/') && r.method !== 'ALL')
      .map((r) => `['${r.method}', '${r.path.replace(/:cle/g, 'hero').replace(/:[a-zA-Z]+/g, 'x').replace(/\/x\/revisions\/x/, '/x/revisions/y')}'`)
    const manquantes = [...new Set(routes)].filter((r) => !source.includes(r))
    expect(manquantes).toEqual([])
  })
})

// ─── S13 : bombe de décompression ────────────────────────────────────────────
describe('S13 — images : bombe de décompression', () => {
  /** PNG de 30 000 × 30 000 pixels (900 Mpx) qui pèse ~110 Ko. */
  async function pngGeant(): Promise<Uint8Array> {
    const crc32 = (buf: Buffer) => {
      let crc = 0xffffffff
      for (const octet of buf) {
        let c = (crc ^ octet) & 0xff
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
        crc = (crc >>> 8) ^ c
      }
      return (crc ^ 0xffffffff) >>> 0
    }
    const bloc = (type: string, data: Buffer) => {
      const longueur = Buffer.alloc(4)
      longueur.writeUInt32BE(data.length)
      const td = Buffer.concat([Buffer.from(type), data])
      const crc = Buffer.alloc(4)
      crc.writeUInt32BE(crc32(td))
      return Buffer.concat([longueur, td, crc])
    }
    const cote = 30_000
    const ihdr = Buffer.alloc(13)
    ihdr.writeUInt32BE(cote, 0)
    ihdr.writeUInt32BE(cote, 4)
    ihdr[8] = 1 // 1 bit par pixel, niveaux de gris
    const ligne = Buffer.alloc(1 + cote / 8)
    const deflate = zlib.createDeflate({ level: 9 })
    const morceaux: Buffer[] = []
    deflate.on('data', (d: Buffer) => morceaux.push(d))
    const fin = new Promise<void>((r) => deflate.on('end', () => r()))
    for (let i = 0; i < cote; i++) deflate.write(ligne)
    deflate.end()
    await fin
    return new Uint8Array(
      Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        bloc('IHDR', ihdr),
        bloc('IDAT', Buffer.concat(morceaux)),
        bloc('IEND', Buffer.alloc(0)),
      ]),
    )
  }

  it('refusée avant décodage (pixels plafonnés), rien d’écrit', async () => {
    const png = await pngGeant()
    expect(png.length).toBeLessThan(1024 * 1024)
    const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'fwt-bombe-'))
    try {
      await expect(traiterImage(png, dossier, 8 * 1024 * 1024)).rejects.toMatchObject({ code: 'too_large' })
      expect(fs.readdirSync(dossier)).toEqual([])
    } finally {
      fs.rmSync(dossier, { recursive: true, force: true })
    }
  })
})

// ─── Lot A de l'audit de défense du 11/12/2026 ───────────────────────────────
describe('AUTH-2 — un ADMIN ne produit jamais un rôle effectif ADMIN', () => {
  it('compte listé dans ADMIN_DISCORD_IDS, pas encore reconnecté : un ADMIN ne peut pas lui donner un rôle', async () => {
    const env = envTest({ ADMIN_DISCORD_IDS: idDiscord(9) })
    await creerUtilisateur(db, 3, 'ADMIN')
    await creerUtilisateur(db, 9, 'USER')
    const res = await appTest(db, env).request('/api/admin/utilisateurs/u9/role', {
      method: 'PATCH',
      headers: entetes('u3'),
      body: JSON.stringify({ role: 'EDITOR' }),
    })
    expect(res.status).toBe(403)
    expect((await db.user.findUniqueOrThrow({ where: { id: 'u9' } })).role).toBe('USER')
  })
})

describe('AUTH-4 — /api/auth/get-session n’est pas exposée', () => {
  it('la route better-auth qui renvoie le jeton de session au JavaScript répond 404', async () => {
    const env = envTest({ DISCORD_CLIENT_ID: idDiscord(7), DISCORD_CLIENT_SECRET: 'c'.repeat(32) })
    const app = creerApp({ db, env, secrets: SECRETS_TEST, auth: creerGestionnaireAuth(db, env, SECRETS_TEST), sources: sourcesTest(), dossierStatique: null, dev: false })
    const res = await app.request('/api/auth/get-session', {}, socket('192.0.2.10'))
    expect(res.status).toBe(404)
  })
})

describe('AUTH-5 — connexion simulée : pas de redirection vers un autre site', () => {
  it.each(['/%5Cevil.example/', '/%09/evil.example/', '//evil.example/'])('retour=%s renvoie vers /admin', async (retour) => {
    const app = appTest(db, envTest({ NODE_ENV: 'test', HOST: '127.0.0.1' }))
    const res = await app.request(`/api/test/connexion?role=USER&retour=${retour}`, {}, socket('127.0.0.1'))
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('/admin')
  })
})

describe('FIC-1 — règlement : une adresse inventée répond 404 sans remplir le cache des pages', () => {
  function sourcesComptees(compteur: Map<string, number>): SourcesRendu {
    return {
      ...sourcesTest(),
      rendu: async () => async (url) => {
        compteur.set(url, (compteur.get(url) ?? 0) + 1)
        return { html: `<title>${url}</title><main>${url}</main>`, status: url === '/404' ? 404 : 200 }
      },
    }
  }

  async function reglement() {
    const cat = await db.regulationCategory.create({ data: { slug: 'general', title: 'Général' } })
    await db.regulationPage.create({ data: { categoryId: cat.id, slug: 'regles', title: 'Règles', content: { type: 'doc', content: [] }, published: true } })
    await db.regulationPage.create({ data: { categoryId: cat.id, slug: 'brouillon', title: 'Brouillon', content: { type: 'doc', content: [] } } })
    const vide = await db.regulationCategory.create({ data: { slug: 'vide', title: 'Vide' } })
    await db.regulationPage.create({ data: { categoryId: vide.id, slug: 'cachee', title: 'Cachée', content: { type: 'doc', content: [] } } })
  }

  it('catégorie et page publiées : rendu inchangé (200)', async () => {
    await reglement()
    const compteur = new Map<string, number>()
    const app = appTest(db, envTest(), sourcesComptees(compteur))
    for (const url of ['/reglement', '/reglement/general', '/reglement/general/regles']) {
      const res = await app.request(url)
      expect(res.status, url).toBe(200)
      expect(await res.text()).toContain(`<main>${url}</main>`)
    }
  })

  it.each(['/reglement/nexiste', '/reglement/nexiste/pas', '/reglement/general/inconnue', '/reglement/general/brouillon', '/reglement/vide', '/reglement/vide/cachee', '/reglement/%E0%A4%A', '/reglement/general/%ZZ'])(
    '%s : page 404',
    async (url) => {
      await reglement()
      const compteur = new Map<string, number>()
      const app = appTest(db, envTest(), sourcesComptees(compteur))
      let res = await app.request(url)
      // Échappement invalide : une redirection vers sa forme canonique (minuscules), puis la 404.
      if (res.status === 301) res = await app.request(res.headers.get('location')!)
      expect(res.status).toBe(404)
      expect(await res.text()).toContain('<main>/404</main>')
      expect([...compteur.keys()]).toEqual(['/404'])
    },
  )

  it('500 adresses inventées : la page d’accueil reste en cache, la 404 est rendue une fois', async () => {
    await reglement()
    const compteur = new Map<string, number>()
    const app = appTest(db, envTest(), sourcesComptees(compteur))
    await app.request('/')
    for (let i = 0; i < 500; i++) await app.request(`/reglement/x/p${i}`)
    await app.request('/')
    expect(compteur.get('/')).toBe(1)
    expect(compteur.get('/404')).toBe(1)
  })
})

describe('AUTH-3 — adresse du site : propriétaire seul', () => {
  const modifier = (app: ReturnType<typeof appTest>, userId: string, siteUrl: string, origin = 'http://localhost') =>
    app.request('/api/admin/adresse', { method: 'PUT', headers: entetes(userId, { origin }), body: JSON.stringify({ siteUrl }) })

  it('un ADMIN ne peut pas changer l’adresse (403) ; le propriétaire garde la main', async () => {
    await creerUtilisateur(db, 3, 'ADMIN')
    await creerUtilisateur(db, 4, 'OWNER')
    await ecrireReglage(db, CLES.setupOwner, 'u4')
    await ecrireReglage(db, CLES.siteUrl, 'http://localhost')
    const app = appTest(db)
    expect((await modifier(app, 'u3', 'https://evil.example')).status).toBe(403)
    expect(await lireReglageTexte(db, CLES.siteUrl)).toBe('http://localhost')
    const res = await app.request('/api/admin/contenu/hero/brouillon', { method: 'DELETE', headers: entetes('u4') })
    expect(res.status).not.toBe(403)
  })

  it('le propriétaire change l’adresse, puis la rétablit depuis la nouvelle', async () => {
    await creerUtilisateur(db, 4, 'OWNER')
    await ecrireReglage(db, CLES.setupOwner, 'u4')
    await ecrireReglage(db, CLES.siteUrl, 'http://localhost')
    const app = appTest(db)
    expect((await modifier(app, 'u4', 'https://nouveau.example')).status).toBe(200)
    expect(await lireReglageTexte(db, CLES.siteUrl)).toBe('https://nouveau.example')
    // Depuis l'ancienne adresse, plus d'écriture ; depuis la nouvelle, oui.
    expect((await modifier(app, 'u4', 'http://localhost')).status).toBe(403)
    expect((await modifier(app, 'u4', 'http://localhost', 'https://nouveau.example')).status).toBe(200)
    expect(await lireReglageTexte(db, CLES.siteUrl)).toBe('http://localhost')
  })

  it('l’écran sait si l’adresse est modifiable par le compte connecté', async () => {
    await creerUtilisateur(db, 3, 'ADMIN')
    await creerUtilisateur(db, 4, 'OWNER')
    const app = appTest(db)
    const vue = async (u: string) => (await (await app.request('/api/admin/adresse', { headers: entetes(u) })).json()).modifiable
    expect(await vue('u3')).toBe(false)
    expect(await vue('u4')).toBe(true)
  })
})

describe('AUTH-1 — un rôle retiré ne reste pas actif', () => {
  const discord = { DISCORD_CLIENT_ID: idDiscord(7), DISCORD_CLIENT_SECRET: 'c'.repeat(32) }
  const ROLE_ADMIN = idDiscord(51)
  const serveur = { ...discord, DISCORD_GUILD_ID: idDiscord(50), DISCORD_ADMIN_ROLE_ID: ROLE_ADMIN }
  const JOUR = 24 * 3600 * 1000

  const appReelle = (env: ReturnType<typeof envTest>) =>
    creerApp({ db, env, secrets: SECRETS_TEST, auth: creerGestionnaireAuth(db, env, SECRETS_TEST), sources: sourcesTest(), dossierStatique: null, dev: false })

  /** Connexion réelle (comme au retour de Discord) : session better-auth et cookie signé. */
  async function connexion(env: ReturnType<typeof envTest>, userId: string): Promise<string> {
    const ctx = await (await creerGestionnaireAuth(db, env, SECRETS_TEST).instance('http://localhost')).$context
    const s = await ctx.internalAdapter.createSession(userId)
    const signature = createHmac('sha256', SECRETS_TEST.authSecret).update(s.token).digest('base64')
    return `better-auth.session_token=${encodeURIComponent(`${s.token}.${signature}`)}`
  }

  async function compte(n: number, role: string, rolesDiscord: string[] | null = null, manuel: string | null = null) {
    await creerUtilisateur(db, n, role)
    if (manuel) await db.user.update({ where: { id: `u${n}` }, data: { manualRole: manuel } })
    await db.account.create({
      data: { id: `a${n}`, userId: `u${n}`, providerId: 'discord', accountId: idDiscord(n), discordRoles: rolesDiscord ? JSON.stringify(rolesDiscord) : null },
    })
  }

  const finSession = async (userId: string) => (await db.session.findFirstOrThrow({ where: { userId }, orderBy: { createdAt: 'desc' } })).expiresAt.getTime()

  it('a) ID retiré de ADMIN_DISCORD_IDS puis redémarrage : rôle recalculé, sessions fermées', async () => {
    await compte(5, 'USER')
    const cookie = await connexion(envTest({ ...discord, ADMIN_DISCORD_IDS: idDiscord(5) }), 'u5')
    expect((await db.user.findUniqueOrThrow({ where: { id: 'u5' } })).role).toBe('ADMIN')
    const apres = envTest({ ...discord, ADMIN_DISCORD_IDS: idDiscord(6) })
    await recalculerRoles(db, apres)
    expect((await db.user.findUniqueOrThrow({ where: { id: 'u5' } })).role).toBe('USER')
    expect(await db.session.count({ where: { userId: 'u5' } })).toBe(0)
    expect((await appReelle(apres).request('/api/admin/utilisateurs', { headers: { cookie } })).status).toBe(401)
    expect((await db.activityLog.findFirstOrThrow({ where: { entityId: 'u5', action: 'ROLE_CHANGED' }, orderBy: { createdAt: 'desc' } })).details).toMatchObject({ cause: 'demarrage' })
  })

  it('a) variable ADMIN_DISCORD_IDS retirée entièrement : le rôle manuel reste, le reste tombe', async () => {
    await compte(5, 'USER')
    await compte(6, 'USER', null, 'EDITOR')
    await compte(1, 'OWNER')
    const avant = envTest({ ...discord, ADMIN_DISCORD_IDS: `${idDiscord(5)},${idDiscord(6)}` })
    await connexion(avant, 'u5')
    await connexion(avant, 'u6')
    expect((await db.user.findUniqueOrThrow({ where: { id: 'u6' } })).role).toBe('ADMIN')
    await recalculerRoles(db, envTest(discord))
    const roles = Object.fromEntries((await db.user.findMany()).map((u) => [u.id, u.role]))
    expect(roles).toEqual({ u1: 'OWNER', u5: 'USER', u6: 'EDITOR' })
    expect(await db.session.count({ where: { userId: { in: ['u5', 'u6'] } } })).toBe(0)
  })

  it('a) rôle inchangé au redémarrage : sessions gardées', async () => {
    await compte(5, 'USER')
    const env = envTest({ ...discord, ADMIN_DISCORD_IDS: idDiscord(5) })
    await connexion(env, 'u5')
    await recalculerRoles(db, env)
    expect(await db.session.count({ where: { userId: 'u5' } })).toBe(1)
  })

  it('b) durée de vie absolue : une session utilisée n’est jamais prolongée', async () => {
    await creerUtilisateur(db, 5, 'ADMIN')
    const cookie = await connexion(envTest(discord), 'u5')
    const fin = new Date(Date.now() + JOUR)
    await db.session.updateMany({ where: { userId: 'u5' }, data: { expiresAt: fin } })
    expect((await appReelle(envTest(discord)).request('/api/admin/me', { headers: { cookie } })).status).toBe(200)
    expect(await finSession('u5')).toBe(fin.getTime())
  })

  it('b) 7 jours pour tous, 24 h quand le rôle effectif vient des rôles du serveur Discord', async () => {
    await compte(5, 'USER', [ROLE_ADMIN])
    await compte(6, 'USER', [ROLE_ADMIN], 'ADMIN')
    await compte(7, 'USER')
    const env = envTest({ ...serveur, ADMIN_DISCORD_IDS: idDiscord(7) })
    for (const u of ['u5', 'u6', 'u7']) await connexion(env, u)
    const maintenant = Date.now()
    expect(await finSession('u5')).toBeLessThanOrEqual(maintenant + JOUR)
    expect(await finSession('u6')).toBeGreaterThan(maintenant + 6 * JOUR)
    expect(await finSession('u7')).toBeGreaterThan(maintenant + 6 * JOUR)
  })

  it('b) au redémarrage, les sessions d’un rôle venu du serveur Discord sont ramenées à 24 h', async () => {
    await compte(5, 'ADMIN', [ROLE_ADMIN])
    await db.session.create({ data: { id: 's5', token: 't5', userId: 'u5', expiresAt: new Date(Date.now() + 7 * JOUR) } })
    await recalculerRoles(db, envTest(serveur))
    expect(await finSession('u5')).toBeLessThanOrEqual(Date.now() + JOUR)
  })

  it('c) connexion où le rôle baisse (rôle Discord perdu) : les autres sessions du compte sont fermées', async () => {
    await compte(5, 'USER', [ROLE_ADMIN])
    const env = envTest(serveur)
    const ancien = await connexion(env, 'u5')
    expect((await db.user.findUniqueOrThrow({ where: { id: 'u5' } })).role).toBe('ADMIN')
    await db.account.update({ where: { id: 'a5' }, data: { discordRoles: '[]' } })
    await connexion(env, 'u5')
    expect((await db.user.findUniqueOrThrow({ where: { id: 'u5' } })).role).toBe('USER')
    expect(await db.session.count({ where: { userId: 'u5' } })).toBe(1)
    expect((await appReelle(env).request('/api/admin/me', { headers: { cookie: ancien } })).status).toBe(401)
  })

  it('d) le propriétaire rétrograde un ADMIN venu des rôles Discord : effet immédiat, sessions fermées', async () => {
    const env = envTest(serveur)
    await creerUtilisateur(db, 1, 'OWNER')
    await compte(2, 'ADMIN', [ROLE_ADMIN])
    await db.session.create({ data: { id: 's2', token: 't2', userId: 'u2', expiresAt: new Date(Date.now() + JOUR) } })
    const res = await appTest(db, env).request('/api/admin/utilisateurs/u2/role', { method: 'PATCH', headers: entetes('u1'), body: JSON.stringify({ role: null }) })
    expect(res.status).toBe(200)
    const corps = await res.json()
    expect(corps.role).toBe('USER')
    // Non durable : le rôle reviendra à la prochaine connexion s'il est toujours donné sur Discord.
    expect(corps.avertissement).toMatch(/prochaine connexion/)
    expect(corps.avertissement).toMatch(/retirez le rôle sur Discord/)
    expect((await db.account.findUniqueOrThrow({ where: { id: 'a2' } })).discordRoles).toBeNull()
    expect(await db.session.count({ where: { userId: 'u2' } })).toBe(0)
  })

  it('d) rétrogradation vers EDITOR : les sessions sont fermées aussi', async () => {
    const env = envTest(serveur)
    await creerUtilisateur(db, 1, 'OWNER')
    await compte(2, 'ADMIN', [ROLE_ADMIN])
    await db.session.create({ data: { id: 's2', token: 't2', userId: 'u2', expiresAt: new Date(Date.now() + JOUR) } })
    const res = await appTest(db, env).request('/api/admin/utilisateurs/u2/role', { method: 'PATCH', headers: entetes('u1'), body: JSON.stringify({ role: 'EDITOR' }) })
    expect((await res.json()).role).toBe('EDITOR')
    expect(await db.session.count({ where: { userId: 'u2' } })).toBe(0)
  })

  it('d) un ADMIN ne peut pas retirer un rôle venu des rôles Discord : erreur claire, pas de succès sans effet', async () => {
    const ROLE_EDITEUR = idDiscord(52)
    const env = envTest({ ...serveur, DISCORD_EDITOR_ROLE_ID: ROLE_EDITEUR })
    await creerUtilisateur(db, 1, 'OWNER')
    await creerUtilisateur(db, 3, 'ADMIN')
    await compte(2, 'EDITOR', [ROLE_EDITEUR])
    const app = appTest(db, env)
    const res = await app.request('/api/admin/utilisateurs/u2/role', { method: 'PATCH', headers: entetes('u3'), body: JSON.stringify({ role: null }) })
    expect(res.status).toBe(409)
    const corps = await res.json()
    expect(corps.code).toBe('role_from_discord')
    expect(corps.error).toMatch(/propriétaire/)
    expect(corps.error).toMatch(/Discord/)
    expect((await db.user.findUniqueOrThrow({ where: { id: 'u2' } })).role).toBe('EDITOR')
    expect((await db.account.findUniqueOrThrow({ where: { id: 'a2' } })).discordRoles).not.toBeNull()
    // Le propriétaire, lui, le peut.
    const owner = await app.request('/api/admin/utilisateurs/u2/role', { method: 'PATCH', headers: entetes('u1'), body: JSON.stringify({ role: null }) })
    expect((await owner.json()).role).toBe('USER')
  })

  it('relecture : synchronisation du rôle en échec à la connexion → session courte (24 h)', async () => {
    await compte(5, 'ADMIN')
    const erreurs = vi.spyOn(log, 'error').mockImplementation(() => {})
    const transaction = vi.spyOn(db, '$transaction').mockRejectedValueOnce(new Error('base indisponible'))
    try {
      await connexion(envTest(discord), 'u5')
    } finally {
      transaction.mockRestore()
      erreurs.mockRestore()
    }
    expect(await finSession('u5')).toBeLessThanOrEqual(Date.now() + JOUR)
  })

  it('relecture : recalculerRoles en échec au démarrage → journalisé, sans bloquer le démarrage', async () => {
    await compte(5, 'ADMIN')
    const erreurs = vi.spyOn(log, 'error').mockImplementation(() => {})
    const lecture = vi.spyOn(db.user, 'findMany').mockRejectedValueOnce(new Error('base indisponible'))
    try {
      await expect(recalculerRoles(db, envTest())).resolves.toBe(0)
      expect(erreurs).toHaveBeenCalled()
    } finally {
      lecture.mockRestore()
      erreurs.mockRestore()
    }
  })

  it('d) compte listé dans ADMIN_DISCORD_IDS : rétrogradation refusée avec un message clair', async () => {
    const env = envTest({ ADMIN_DISCORD_IDS: idDiscord(2) })
    await creerUtilisateur(db, 1, 'OWNER')
    await compte(2, 'ADMIN')
    const res = await appTest(db, env).request('/api/admin/utilisateurs/u2/role', { method: 'PATCH', headers: entetes('u1'), body: JSON.stringify({ role: null }) })
    expect(res.status).toBe(409)
    const corps = await res.json()
    expect(corps.code).toBe('admin_from_env')
    expect(corps.error).toContain('ADMIN_DISCORD_IDS')
    expect((await db.user.findUniqueOrThrow({ where: { id: 'u2' } })).role).toBe('ADMIN')
  })
})

describe('SEC-1 — secret Discord indéchiffrable (AUTH_SECRET changé, secrets.json perdu) : mode secours', () => {
  const CODE_SECOURS = 'WXYZ-2345'
  const NOUVEAUX = { ...SECRETS_TEST, authSecret: 'rotation-'.padEnd(48, 'y') }
  const ancienSecret = () => chiffrer('a'.repeat(32), SECRETS_TEST.authSecret, USAGE_SECRET_DISCORD)

  async function installe(secretDiscord: string | null = ancienSecret()) {
    await creerUtilisateur(db, 1, 'OWNER')
    await ecrireReglage(db, CLES.setupOwner, 'u1')
    await ecrireReglage(db, CLES.siteUrl, 'http://localhost')
    await ecrireReglage(db, CLES.discordClientId, idDiscord(70))
    if (secretDiscord) await ecrireReglage(db, CLES.discordClientSecret, secretDiscord)
  }

  function appSecours(env = envTest(), secrets = NOUVEAUX) {
    const auth = creerGestionnaireAuth(db, env, secrets)
    return { auth, app: creerApp({ db, env, secrets, auth, sources: sourcesTest(), dossierStatique: null, dev: false, codeSecours: CODE_SECOURS }) }
  }
  const poster = (app: ReturnType<typeof appSecours>['app'], chemin: string, corps: unknown, extra: Record<string, string> = {}, ip = '192.0.2.20') =>
    app.request(chemin, { method: 'POST', headers: entetes(undefined, extra), body: JSON.stringify(corps) }, socket(ip))
  const cookieDe = (res: Response) => (res.headers.get('set-cookie') ?? '').split(';')[0]!

  it('rouvre seulement l’étape Discord, avec le code de secours ; se referme une fois le secret ressaisi', async () => {
    await installe()
    const { app, auth } = appSecours()
    expect(await auth.identifiants()).toBeNull()
    expect((await app.request('/setup', {}, socket('192.0.2.20'))).status).toBe(200)

    // Le code d'installation ne sert plus ; le code de secours, oui.
    expect((await poster(app, '/api/setup/code', { code: 'ABCD-EFGH' })).status).toBe(403)
    const code = await poster(app, '/api/setup/code', { code: CODE_SECOURS.toLowerCase() })
    expect(code.status).toBe(200)
    const cookie = cookieDe(code)
    expect(await lireReglageTexte(db, CLES.siteUrl)).toBe('http://localhost')

    // Ni premier propriétaire ni adresse : seule l'étape Discord est rouverte.
    expect((await poster(app, '/api/setup/claim', {}, { cookie })).status).toBe(404)
    expect((await poster(app, '/api/setup/discord', { clientId: idDiscord(71), clientSecret: 'b'.repeat(32) })).status).toBe(403)
    const discord = await poster(app, '/api/setup/discord', { clientId: idDiscord(71), clientSecret: 'b'.repeat(32) }, { cookie })
    expect(discord.status).toBe(200)
    expect(await auth.identifiants()).toEqual({ clientId: idDiscord(71), clientSecret: 'b'.repeat(32), source: 'setup' })
    const journal = await db.activityLog.findFirstOrThrow({ where: { entityId: 'discord' } })
    expect(journal).toMatchObject({ actorLabel: 'secours' })

    // Tant qu'aucune connexion n'a réussi, le mode reste ouvert : une ressaisie erronée se corrige.
    const page = await app.request('/setup', { headers: { cookie } }, socket('192.0.2.20'))
    expect(page.status).toBe(200)
    expect(await page.text()).toContain('"secoursEnAttente":true')
    const correction = await poster(app, '/api/setup/discord', { clientId: idDiscord(72), clientSecret: 'c'.repeat(32) }, { cookie })
    expect(correction.status).toBe(200)
    expect((await auth.identifiants())?.clientId).toBe(idDiscord(72))
    expect((await poster(app, '/api/setup/claim', {}, { cookie })).status).toBe(404)

    // Première connexion réussie : le mode est refermé.
    const ctx = await (await auth.instance('http://localhost')).$context
    await ctx.internalAdapter.createSession('u1')
    expect((await app.request('/setup', {}, socket('192.0.2.20'))).status).toBe(404)
    expect((await poster(app, '/api/setup/code', { code: CODE_SECOURS })).status).toBe(404)
    expect((await poster(app, '/api/setup/discord', { clientId: idDiscord(73), clientSecret: 'd'.repeat(32) }, { cookie })).status).toBe(404)
  })

  it('essais du code de secours limités', async () => {
    await installe()
    const { app } = appSecours()
    const statuts: number[] = []
    for (let i = 0; i < 11; i++) statuts.push((await poster(app, '/api/setup/code', { code: 'MAUV-AISE' })).status)
    expect(statuts.slice(0, 10).every((s) => s === 403)).toBe(true)
    expect(statuts[10]).toBe(429)
    expect((await poster(app, '/api/setup/code', { code: CODE_SECOURS })).status).toBe(429)
  })

  it('pas de mode secours si le secret se déchiffre, s’il est absent, ou si l’environnement fournit Discord', async () => {
    await installe(chiffrer('a'.repeat(32), NOUVEAUX.authSecret, USAGE_SECRET_DISCORD))
    expect((await appSecours().app.request('/setup')).status).toBe(404)
    await db.setting.delete({ where: { key: CLES.discordClientSecret } })
    expect((await appSecours().app.request('/setup')).status).toBe(404)
    await ecrireReglage(db, CLES.discordClientSecret, ancienSecret())
    expect((await appSecours(envTest({ DISCORD_CLIENT_ID: idDiscord(7), DISCORD_CLIENT_SECRET: 'c'.repeat(32) })).app.request('/setup')).status).toBe(404)
    expect((await poster(appSecours(envTest({ DISCORD_CLIENT_ID: idDiscord(7), DISCORD_CLIENT_SECRET: 'c'.repeat(32) })).app, '/api/setup/code', { code: CODE_SECOURS })).status).toBe(404)
  })

  it('mode secours actif : modeSecoursActif le signale (journaux du démarrage)', async () => {
    await installe()
    expect(await modeSecoursActif(db, envTest(), creerGestionnaireAuth(db, envTest(), NOUVEAUX))).toBe(true)
    expect(await modeSecoursActif(db, envTest(), creerGestionnaireAuth(db, envTest(), SECRETS_TEST))).toBe(false)
  })
})

describe('Relecture — lecture des rôles Discord à la connexion (panne ≠ pas membre, FIC-4)', () => {
  const reponse = (status: number, corps = '{}', entetesRes: Record<string, string> = {}) =>
    (async () => new Response(corps, { status, headers: entetesRes })) as unknown as typeof fetch

  it('404 ou 403 : pas membre, aucun rôle', async () => {
    expect(await rolesDuMembre('jeton', idDiscord(50), reponse(404))).toEqual([])
    expect(await rolesDuMembre('jeton', idDiscord(50), reponse(403))).toEqual([])
  })

  it('429, 5xx, délai dépassé, réponse trop grande ou illisible : erreur de lecture (null), pas une liste vide', async () => {
    expect(await rolesDuMembre('jeton', idDiscord(50), reponse(429))).toBeNull()
    expect(await rolesDuMembre('jeton', idDiscord(50), reponse(503))).toBeNull()
    expect(await rolesDuMembre('jeton', idDiscord(50), (async () => { throw new DOMException('délai', 'TimeoutError') }) as unknown as typeof fetch)).toBeNull()
    expect(await rolesDuMembre('jeton', idDiscord(50), reponse(200, JSON.stringify({ roles: [idDiscord(51)], x: 'a'.repeat(70_000) })))).toBeNull()
    expect(await rolesDuMembre('jeton', idDiscord(50), reponse(200, 'pas du json'))).toBeNull()
  })

  it('redirections refusées, réponse lue avec une limite', async () => {
    let options: RequestInit | undefined
    const espion = (async (_url: string, o: RequestInit) => {
      options = o
      return new Response(JSON.stringify({ roles: [idDiscord(51), 'pas-un-id'] }), { status: 200 })
    }) as unknown as typeof fetch
    expect(await rolesDuMembre('jeton', idDiscord(50), espion)).toEqual([idDiscord(51)])
    expect(options?.redirect).toBe('error')
  })

  it('panne de Discord à la connexion : les rôles déjà mémorisés sont gardés (pas de rétrogradation)', async () => {
    const env = envTest({ DISCORD_CLIENT_ID: idDiscord(7), DISCORD_CLIENT_SECRET: 'c'.repeat(32), DISCORD_GUILD_ID: idDiscord(50), DISCORD_ADMIN_ROLE_ID: idDiscord(51) })
    const g = creerGestionnaireAuth(db, env, SECRETS_TEST)
    const options = (await g.instance('http://localhost')).options as { socialProviders: { discord: { getAccountFields: (t: { accessToken: string }) => Promise<Record<string, unknown>> } } }
    const original = globalThis.fetch
    globalThis.fetch = reponse(503)
    try {
      const champs = await options.socialProviders.discord.getAccountFields({ accessToken: 'jeton' })
      expect(champs).not.toHaveProperty('discordRoles')
    } finally {
      globalThis.fetch = original
    }
  })
})

describe('Relecture FIC-1 — adresses non canoniques (casse, barres) : redirection 301, sans rendu ni cache', () => {
  const sources = (compteur: Map<string, number>): SourcesRendu => ({
    ...sourcesTest(),
    rendu: async () => async (url) => {
      compteur.set(url, (compteur.get(url) ?? 0) + 1)
      return { html: `<title>${url}</title><main>${url}</main>`, status: url === '/404' ? 404 : 200 }
    },
  })

  it('600 variantes de casse et de barres ne font pas grossir le cache des pages', async () => {
    const compteur = new Map<string, number>()
    const app = appTest(db, envTest(), sources(compteur))
    await app.request('/mentions-legales')
    const taille = tailleCacheSsr()
    const base = 'mentions-legales'
    for (let i = 0; i < 600; i++) {
      const casse = [...base].map((ch, j) => ((i >> (j % 10)) & 1 ? ch.toUpperCase() : ch)).join('')
      const variante = i % 3 === 0 ? `/${casse}/` : i % 3 === 1 ? `/${casse}//` : `//${casse}`
      const res = await app.request(`http://localhost${variante}`)
      if (variante !== '/mentions-legales') expect(res.status, variante).toBe(301)
    }
    expect(tailleCacheSsr()).toBe(taille)
    expect([...compteur.values()].reduce((a, b) => a + b, 0)).toBe(1)
  })

  it('/CGU/?a=1 redirige vers /cgu?a=1 ; /REGLEMENT/x/y vers /reglement/x/y', async () => {
    const app = appTest(db)
    const r1 = await app.request('/CGU/?a=1')
    expect(r1.status).toBe(301)
    expect(r1.headers.get('location')).toBe('/cgu?a=1')
    const r2 = await app.request('/REGLEMENT/x/y')
    expect(r2.headers.get('location')).toBe('/reglement/x/y')
  })

  it.each(['//evil.example/', '//evil.example', '///evil.example/', '/\\evil.example/', '/%5Cevil.example/'])('%s : jamais de redirection vers un autre site', async (chemin) => {
    const res = await appTest(db).request(`http://localhost${chemin}`)
    const cible = res.headers.get('location')
    if (cible) {
      expect(cible).toMatch(/^\/(?![/\\])/)
      expect(new URL(cible, 'http://localhost').host).toBe('localhost')
    }
  })

  it('adresses canoniques, API et médias : pas de redirection', async () => {
    const app = appTest(db)
    expect((await app.request('/')).status).toBe(200)
    expect((await app.request('/cgu')).status).toBe(200)
    expect((await app.request('/api/health')).status).toBe(200)
    expect((await app.request('/API/HEALTH')).status).not.toBe(301)
    expect((await app.request('/uploads/ABC.webp')).status).toBe(404)
  })
})

describe('Relecture FIC-1 — lettres encodées', () => {
  it('/cg%55 (« /cgU ») redirige vers /cgu, sans rendu', async () => {
    const res = await appTest(db).request('/cg%55')
    expect(res.status).toBe(301)
    expect(res.headers.get('location')).toBe('/cgu')
  })

  it('caractères non ASCII : redirection encodée, sans boucle', async () => {
    const app = appTest(db)
    const res = await app.request('/R%C3%A8gles')
    expect(res.headers.get('location')).toBe('/r%C3%A8gles')
    expect((await app.request('/r%C3%A8gles')).status).not.toBe(301)
  })
})

// ─── Lot C de l'audit de défense du 11/12/2026 (durcissement) ────────────────
describe('FIC-2 — limites de débit : préfixe /64 en IPv6, table bornée', () => {
  it('clé normalisée : /64 pour IPv6, IPv4 pour une adresse IPv4-mappée', () => {
    expect(cleAdresseIp('2001:db8:1:2::5')).toBe('2001:0db8:0001:0002:0000:0000:0000:0000')
    expect(cleAdresseIp('2001:DB8:1:2:aaaa:bbbb:cccc:dddd')).toBe('2001:0db8:0001:0002:0000:0000:0000:0000')
    expect(cleAdresseIp('::1')).toBe('0000:0000:0000:0000:0000:0000:0000:0000')
    expect(cleAdresseIp('fe80::1%eth0')).toBe('fe80:0000:0000:0000:0000:0000:0000:0000')
    expect(cleAdresseIp('::ffff:203.0.113.7')).toBe('203.0.113.7')
    expect(cleAdresseIp('::ffff:cb00:7107')).toBe('203.0.113.7')
    expect(cleAdresseIp('203.0.113.7')).toBe('203.0.113.7')
    expect(cleAdresseIp('inconnue')).toBe('inconnue')
  })

  it('12 essais du code depuis 12 adresses du même /64 : les 11e et 12e sont refusés (429)', async () => {
    const app = appTest(db, envTest())
    const statuts: number[] = []
    for (let i = 0; i < 12; i++) {
      const res = await app.request(
        '/api/setup/code',
        { method: 'POST', headers: entetes(), body: JSON.stringify({ code: 'MAUV-AISE' }) },
        socket(`2001:db8:1:2::${(i + 1).toString(16)}`),
      )
      statuts.push(res.status)
    }
    expect(statuts.slice(10)).toEqual([429, 429])
  })

  it('IPv4-mappée et IPv4 partagent le même compteur', async () => {
    const app = appTest(db, envTest())
    const statuts: number[] = []
    for (let i = 0; i < 12; i++) {
      const res = await app.request(
        '/api/setup/code',
        { method: 'POST', headers: entetes(), body: JSON.stringify({ code: 'MAUV-AISE' }) },
        socket(i % 2 ? '203.0.113.9' : '::ffff:203.0.113.9'),
      )
      statuts.push(res.status)
    }
    expect(statuts.slice(10)).toEqual([429, 429])
  })

  it('better-auth reçoit la même adresse normalisée (valide)', async () => {
    let vue: string | null = null
    const auth = {
      ...authSimulee(db),
      instance: async () => ({
        handler: async (req: Request) => {
          vue = req.headers.get('x-fwt-client-ip')
          return new Response('ok')
        },
      }),
    } as unknown as ReturnType<typeof authSimulee>
    const app = creerApp({ db, env: envTest(), secrets: SECRETS_TEST, auth, sources: sourcesTest(), dossierStatique: null, dev: false })
    await app.request('/api/auth/ok', {}, socket('2001:db8:1:2:3:4:5:6'))
    expect(vue).toBe('2001:0db8:0001:0002:0000:0000:0000:0000')
  })

  it('la table du limiteur reste bornée (50 000 entrées), la plus ancienne est évincée', () => {
    const l = new LimiteurDebit()
    const t = Date.now()
    for (let i = 0; i < 200_000; i++) l.consommer(`recherche:${i}`, 30, 60, t)
    const fenetres = (l as unknown as { fenetres: Map<string, unknown> }).fenetres
    expect(fenetres.size).toBeLessThanOrEqual(50_000)
    expect(fenetres.has('recherche:0')).toBe(false)
    expect(fenetres.has('recherche:199999')).toBe(true)
  })
})

describe('FIC-3 — médias : coût de décodage borné', () => {
  /** PNG gris 1 bit, très léger quelle que soit sa taille en pixels. */
  function pngGris1Bit(largeur: number, hauteur: number): Uint8Array<ArrayBuffer> {
    const crc32 = (buf: Buffer) => {
      let crc = 0xffffffff
      for (const o of buf) {
        let c = (crc ^ o) & 0xff
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
        crc = (crc >>> 8) ^ c
      }
      return (crc ^ 0xffffffff) >>> 0
    }
    const bloc = (type: string, data: Buffer) => {
      const l = Buffer.alloc(4)
      l.writeUInt32BE(data.length)
      const td = Buffer.concat([Buffer.from(type), data])
      const c = Buffer.alloc(4)
      c.writeUInt32BE(crc32(td))
      return Buffer.concat([l, td, c])
    }
    const ihdr = Buffer.alloc(13)
    ihdr.writeUInt32BE(largeur, 0)
    ihdr.writeUInt32BE(hauteur, 4)
    ihdr[8] = 1
    const ligne = Buffer.alloc(1 + Math.ceil(largeur / 8))
    const brut = Buffer.concat(Array.from({ length: hauteur }, () => ligne))
    return new Uint8Array(
      Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        bloc('IHDR', ihdr),
        bloc('IDAT', zlib.deflateSync(brut, { level: 9 })),
        bloc('IEND', Buffer.alloc(0)),
      ]),
    )
  }

  it('une image de 30 Mpx (au-delà de 25 Mpx) est refusée avant décodage, rien d’écrit', async () => {
    const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'fwt-fic3-'))
    try {
      await expect(traiterImage(pngGris1Bit(6000, 5000), dossier, 8 * 1024 * 1024)).rejects.toMatchObject({
        code: 'too_large',
        message: expect.stringMatching(/25 mégapixels au plus/),
      })
      expect(fs.readdirSync(dossier)).toEqual([])
    } finally {
      fs.rmSync(dossier, { recursive: true, force: true })
    }
  })

  it('relecture : route d’envoi, image au-delà de 25 Mpx → 413 too_large avec un message clair', async () => {
    await creerUtilisateur(db, 1, 'EDITOR')
    const corps = new FormData()
    corps.append('fichier', new File([pngGris1Bit(6000, 5000)], 'grande.png', { type: 'image/png' }))
    const res = await appTest(db).request('/api/admin/medias', { method: 'POST', headers: { origin: ORIGINE, 'x-test-user': 'u1' }, body: corps })
    expect(res.status).toBe(413)
    expect(await res.json()).toMatchObject({ code: 'too_large', error: expect.stringMatching(/25 mégapixels au plus/) })
  })

  it('relecture : un envoi refusé « occupé » (503) ne consomme pas le plafond d’envoi du compte', async () => {
    await creerUtilisateur(db, 1, 'EDITOR')
    const app = appTest(db)
    const png = pngGris1Bit(1200, 800)
    const envoi = () => {
      const corps = new FormData()
      corps.append('fichier', new File([png], 'a.png', { type: 'image/png' }))
      return app.request('/api/admin/medias', { method: 'POST', headers: { origin: ORIGINE, 'x-test-user': 'u1' }, body: corps })
    }
    const reponses = await Promise.all(Array.from({ length: ATTENTES_MAX_IMAGES + 4 }, envoi))
    const acceptes = reponses.filter((r) => r.status === 201).length
    expect(reponses.some((r) => r.status === 503)).toBe(true)
    // Plafond : 30 envois par 10 min. Il reste exactement 30 - acceptés envois permis.
    const statuts: number[] = []
    for (let i = 0; i < 30 - acceptes + 1; i++) {
      const res = await app.request('/api/admin/medias', { method: 'POST', headers: { origin: ORIGINE, 'x-test-user': 'u1', 'content-type': 'text/plain' }, body: 'x' })
      statuts.push(res.status)
    }
    expect(statuts.slice(0, -1).every((st) => st === 415)).toBe(true)
    expect(statuts.at(-1)).toBe(429)
  }, 60_000)

  it('sharp : un seul fil de calcul, sans cache', async () => {
    const sharp = (await import('sharp')).default
    expect(sharp.concurrency()).toBe(1)
    expect(sharp.cache().files.max).toBe(0)
    expect(sharp.cache().items.max).toBe(0)
  })

  it('un seul traitement à la fois ; au-delà des attentes permises, refus propre (busy)', async () => {
    const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'fwt-fic3-file-'))
    try {
      const png = pngGris1Bit(1200, 800)
      const envois = Array.from({ length: ATTENTES_MAX_IMAGES + 2 }, () => traiterImage(png, dossier, 8 * 1024 * 1024))
      const resultats = await Promise.allSettled(envois)
      const refus = resultats.filter((r) => r.status === 'rejected')
      expect(refus).toHaveLength(1)
      expect((refus[0] as PromiseRejectedResult).reason).toMatchObject({ code: 'busy' })
      expect(resultats.filter((r) => r.status === 'fulfilled')).toHaveLength(ATTENTES_MAX_IMAGES + 1)
    } finally {
      fs.rmSync(dossier, { recursive: true, force: true })
    }
  }, 60_000)

  it('file de traitement : jamais deux tâches en même temps, ordre d’arrivée', async () => {
    const file = new FileTraitements(10)
    let actifs = 0
    let pic = 0
    const ordre: number[] = []
    await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        file.executer(async () => {
          actifs++
          pic = Math.max(pic, actifs)
          await new Promise((r) => setTimeout(r, 5))
          ordre.push(i)
          actifs--
        }),
      ),
    )
    expect(pic).toBe(1)
    expect(ordre).toEqual([0, 1, 2, 3, 4])
    // Une tâche en échec libère la file.
    await expect(
      file.executer(async () => {
        throw new Error('x')
      }),
    ).rejects.toThrow('x')
    await expect(file.executer(async () => 42)).resolves.toBe(42)
  })

  it('route d’envoi : file pleine → 503 avec Retry-After', async () => {
    await creerUtilisateur(db, 1, 'EDITOR')
    const app = appTest(db)
    const png = pngGris1Bit(1200, 800)
    const envoi = () => {
      const corps = new FormData()
      corps.append('fichier', new File([png], 'a.png', { type: 'image/png' }))
      return app.request('/api/admin/medias', { method: 'POST', headers: { origin: ORIGINE, 'x-test-user': 'u1' }, body: corps })
    }
    const reponses = await Promise.all(Array.from({ length: ATTENTES_MAX_IMAGES + 3 }, envoi))
    const occupe = reponses.filter((r) => r.status === 503)
    expect(occupe.length).toBeGreaterThanOrEqual(1)
    expect(occupe[0]!.headers.get('retry-after')).toBeTruthy()
    expect(await occupe[0]!.json()).toMatchObject({ code: 'busy' })
  }, 60_000)
})

describe('SEC-2 — secrets : avertissements, rien supprimé', () => {
  let tmp: string
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fwt-sec2-'))
  })
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }))

  it('a) secrets.json garde un authSecret différent de celui de l’environnement : avertissement, fichier intact', () => {
    const s1 = chargerSecrets(tmp, undefined, () => {}).authSecret
    const avertissements: string[] = []
    const s = chargerSecrets(tmp, 'rotation-env-'.padEnd(48, 'z'), (m) => avertissements.push(m))
    expect(s.authSecretSource).toBe('env')
    expect(avertissements.join('\n')).toMatch(/secrets\.json.*authSecret/s)
    expect(JSON.parse(fs.readFileSync(s.fichier, 'utf8')).authSecret).toBe(s1)
  })

  it('a) même secret dans le fichier et l’environnement : pas d’avertissement', () => {
    const s1 = chargerSecrets(tmp, undefined, () => {}).authSecret
    const avertissements: string[] = []
    chargerSecrets(tmp, s1, (m) => avertissements.push(m))
    expect(avertissements).toEqual([])
  })

  it('b) l’environnement fournissait AUTH_SECRET puis plus : avertissement au retour au fichier, secret jamais écrit', () => {
    const duEnv = 'secret-env-'.padEnd(48, 'q')
    const s0 = chargerSecrets(tmp, duEnv, () => {})
    expect(fs.readFileSync(s0.fichier, 'utf8')).not.toContain(duEnv)
    const avertissements: string[] = []
    const s = chargerSecrets(tmp, undefined, (m) => avertissements.push(m))
    expect(s.authSecretSource).toBe('fichier')
    expect(s.authSecretGenere).toBe(true)
    expect(avertissements.join('\n')).toMatch(/AUTH_SECRET/)
  })

  it('b) fichier S1 → environnement S2 → environnement perdu : retour à S1 signalé', () => {
    const s1 = chargerSecrets(tmp, undefined, () => {}).authSecret
    chargerSecrets(tmp, 'rotation-env-'.padEnd(48, 'z'), () => {})
    const avertissements: string[] = []
    const apres = chargerSecrets(tmp, undefined, (m) => avertissements.push(m))
    expect(apres.authSecret).toBe(s1)
    expect(apres.authSecretGenere).toBe(false)
    expect(avertissements.length).toBeGreaterThan(0)
  })

  it('premier démarrage sans environnement : aucun avertissement', () => {
    const avertissements: string[] = []
    const s = chargerSecrets(tmp, undefined, (m) => avertissements.push(m))
    expect(s.authSecretGenere).toBe(true)
    expect(avertissements).toEqual([])
    const avertissements2: string[] = []
    expect(chargerSecrets(tmp, undefined, (m) => avertissements2.push(m)).authSecretGenere).toBe(false)
    expect(avertissements2).toEqual([])
  })

  it('c) secret neuf alors que la base contient une installation : avertissement fort vers le mode secours', async () => {
    const neuf = { ...SECRETS_TEST, authSecretSource: 'fichier' as const, authSecretGenere: true }
    const sansInstallation: string[] = []
    await avertirSecretNeuf(db, neuf, (m) => sansInstallation.push(m))
    expect(sansInstallation).toEqual([])

    await ecrireReglage(db, CLES.discordClientSecret, 'v1.x.y.z')
    const avecSecretDiscord: string[] = []
    await avertirSecretNeuf(db, neuf, (m) => avecSecretDiscord.push(m))
    expect(avecSecretDiscord.join('\n')).toMatch(/secours/i)

    await db.setting.deleteMany({})
    await ecrireReglage(db, CLES.setupOwner, 'u1')
    const avecProprietaire: string[] = []
    await avertirSecretNeuf(db, neuf, (m) => avecProprietaire.push(m))
    expect(avecProprietaire.join('\n')).toMatch(/secours/i)

    const relu: string[] = []
    await avertirSecretNeuf(db, { ...neuf, authSecretGenere: false }, (m) => relu.push(m))
    expect(relu).toEqual([])
  })
})

describe.skipIf(process.platform === 'win32')('SEC-3 — droits du dossier de données et de la base', () => {
  let tmp: string
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fwt-sec3-'))
  })
  afterEach(() => {
    vi.restoreAllMocks()
    fs.rmSync(tmp, { recursive: true, force: true })
  })

  it('DATA_DIR ramené à 700, app.db, -wal et -shm à 600', () => {
    const dataDir = path.join(tmp, 'data')
    fs.mkdirSync(dataDir)
    fs.chmodSync(dataDir, 0o755)
    const base = path.join(dataDir, 'app.db')
    for (const f of [base, `${base}-wal`, `${base}-shm`]) {
      fs.writeFileSync(f, '')
      fs.chmodSync(f, 0o644)
    }
    resserrerDroits(dataDir, base, () => {})
    expect(fs.statSync(dataDir).mode & 0o777).toBe(0o700)
    for (const f of [base, `${base}-wal`, `${base}-shm`]) expect(fs.statSync(f).mode & 0o777).toBe(0o600)
  })

  it('fichiers absents ignorés ; chmod impossible : avertissement, le démarrage continue', () => {
    const dataDir = path.join(tmp, 'data')
    fs.mkdirSync(dataDir)
    const base = path.join(dataDir, 'app.db')
    fs.writeFileSync(base, '')
    vi.spyOn(fs, 'chmodSync').mockImplementation(() => {
      throw Object.assign(new Error('EPERM'), { code: 'EPERM' })
    })
    const avertissements: string[] = []
    expect(() => resserrerDroits(dataDir, base, (m) => avertissements.push(m))).not.toThrow()
    expect(avertissements.length).toBeGreaterThanOrEqual(1)
  })
})

describe('SEC-5 — suppression de compte et purge des sessions', () => {
  const supprimer = (app: ReturnType<typeof appTest>, id: string, par: string) =>
    app.request(`/api/admin/utilisateurs/${id}`, { method: 'DELETE', headers: entetes(par) })

  it('le propriétaire supprime un compte : sessions et comptes liés partent, journal sans donnée personnelle', async () => {
    await creerUtilisateur(db, 1, 'OWNER')
    await creerUtilisateur(db, 2, 'EDITOR')
    await db.session.create({
      data: { id: 's2', token: 't2', userId: 'u2', expiresAt: new Date(Date.now() + 86_400_000), ipAddress: '203.0.113.7', userAgent: 'UA' },
    })
    await db.account.create({ data: { id: 'a2', accountId: idDiscord(2), providerId: 'discord', userId: 'u2', accessToken: 'x' } })
    await db.activityLog.create({ data: { action: 'ROLE_CHANGED', entityType: 'USER', entityId: 'u2', entityName: 'Membre 2', userId: 'u1' } })
    await db.activityLog.create({ data: { action: 'UPDATED', entityType: 'CONTENT', entityId: 'hero', userId: 'u2' } })
    const app = appTest(db)
    const res = await supprimer(app, 'u2', 'u1')
    expect(res.status).toBe(200)
    expect(await db.user.count({ where: { id: 'u2' } })).toBe(0)
    expect(await db.session.count({ where: { userId: 'u2' } })).toBe(0)
    expect(await db.account.count({ where: { userId: 'u2' } })).toBe(0)
    const journal = await db.activityLog.findMany({ where: { entityId: 'u2' }, orderBy: { createdAt: 'asc' } })
    const suppression = journal.find((l) => l.action === 'DELETED')
    expect(suppression).toMatchObject({ entityType: 'USER', userId: 'u1', entityName: null })
    expect(JSON.stringify(journal)).not.toContain('Membre 2')
    expect(JSON.stringify(journal)).not.toContain(idDiscord(2))
    expect((await db.activityLog.findFirst({ where: { entityId: 'hero' } }))?.userId).toBeNull()
  })

  it('réservé au propriétaire : un ADMIN reçoit 403, rien n’est supprimé', async () => {
    await creerUtilisateur(db, 1, 'ADMIN')
    await creerUtilisateur(db, 2)
    const res = await supprimer(appTest(db), 'u2', 'u1')
    expect(res.status).toBe(403)
    expect(await db.user.count({ where: { id: 'u2' } })).toBe(1)
  })

  it('ni soi-même, ni un compte propriétaire ; compte inconnu : 404', async () => {
    await creerUtilisateur(db, 1, 'OWNER')
    await creerUtilisateur(db, 2, 'OWNER')
    const app = appTest(db)
    expect((await supprimer(app, 'u1', 'u1')).status).toBe(409)
    expect((await supprimer(app, 'u2', 'u1')).status).toBe(409)
    expect(await db.user.count()).toBe(2)
    expect((await supprimer(app, 'u9', 'u1')).status).toBe(404)
  })

  it('purge des sessions expirées : les valides restent', async () => {
    await creerUtilisateur(db, 1)
    await db.session.create({ data: { id: 'vieille', token: 'tv', userId: 'u1', expiresAt: new Date(Date.now() - 1000), ipAddress: '203.0.113.7' } })
    await db.session.create({ data: { id: 'neuve', token: 'tn', userId: 'u1', expiresAt: new Date(Date.now() + 86_400_000) } })
    expect(await purgerSessionsExpirees(db)).toBe(1)
    expect((await db.session.findMany()).map((s) => s.id)).toEqual(['neuve'])
  })

  it('purge planifiée : au démarrage puis chaque jour, minuterie qui ne retient pas le processus', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
    try {
      await creerUtilisateur(db, 1)
      await db.session.create({ data: { id: 'vieille', token: 'tv', userId: 'u1', expiresAt: new Date(Date.now() - 1000) } })
      const minuterie = planifierPurgeSessions(db)
      try {
        expect(minuterie.hasRef()).toBe(false)
        await vi.waitFor(async () => expect(await db.session.count()).toBe(0))
        await db.session.create({ data: { id: 'bientot', token: 'tb', userId: 'u1', expiresAt: new Date(Date.now() + 3_600_000) } })
        await vi.advanceTimersByTimeAsync(24 * 3_600_000)
        await vi.waitFor(async () => expect(await db.session.count()).toBe(0))
      } finally {
        clearInterval(minuterie)
      }
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('Relecture lot C — limiteur et clé d’adresse', () => {
  it('table pleine : les fenêtres expirées partent d’abord, un compteur bloqué récent n’est pas remis à zéro', () => {
    const l = new LimiteurDebit(3)
    const t = 1_000_000
    // « bloque » : fenêtre longue, ouverte en premier (la plus ancienne), limite dépassée.
    l.consommer('bloque', 1, 3600, t)
    expect(l.consommer('bloque', 1, 3600, t)).toBeGreaterThan(0)
    // Deux fenêtres courtes ouvertes après, expirées 2 s plus tard.
    l.consommer('court:1', 10, 1, t)
    l.consommer('court:2', 10, 1, t)
    // Table pleine, nouvelle clé avant la collecte périodique (60 s) : on évince les expirées.
    l.consommer('nouvelle', 10, 60, t + 2000)
    l.consommer('autre', 10, 60, t + 2500)
    expect(l.consommer('bloque', 1, 3600, t + 3000)).toBeGreaterThan(0)
  })

  it('table pleine sans fenêtre expirée : la plus ancienne est évincée', () => {
    const l = new LimiteurDebit(2)
    const t = 1_000_000
    l.consommer('a', 10, 60, t)
    l.consommer('b', 10, 60, t)
    l.consommer('c', 10, 60, t + 1000)
    const fenetres = (l as unknown as { fenetres: Map<string, unknown> }).fenetres
    expect([...fenetres.keys()]).toEqual(['b', 'c'])
  })

  it('adresse avec port ou crochets ; valeur vide traitée comme inconnue', () => {
    expect(cleAdresseIp('203.0.113.7:80')).toBe('203.0.113.7')
    expect(cleAdresseIp('[::1]')).toBe('0000:0000:0000:0000:0000:0000:0000:0000')
    expect(cleAdresseIp('[::1]:443')).toBe('0000:0000:0000:0000:0000:0000:0000:0000')
    expect(cleAdresseIp('[2001:db8:1:2::5]:443')).toBe('2001:0db8:0001:0002:0000:0000:0000:0000')
    expect(cleAdresseIp('[::ffff:203.0.113.7]:80')).toBe('203.0.113.7')
    expect(cleAdresseIp('')).toBe('inconnue')
    expect(cleAdresseIp('   ')).toBe('inconnue')
  })
})

// ─── Lot D : points mineurs de l'audit de défense ───────────────────────────
describe('FIC-5 — code FiveM : un seul motif (réglages, FIVEM_SERVER_CODE, relais de statut)', () => {
  const base = DEFAULTS.reglages
  const appelsFivem = () => {
    const urls: string[] = []
    const fn = (async (url: string | URL | Request) => {
      urls.push(String(url))
      return new Response(JSON.stringify({ Data: { clients: 1, sv_maxclients: 8 } }))
    }) as typeof fetch
    return { urls, fn }
  }

  it('3 à 16 lettres ou chiffres partout ; au-delà, refusé partout', async () => {
    for (const code of ['abc', 'abcdefghij123456']) {
      expect(ReglagesSchema.safeParse({ ...base, fivem: code }).success, code).toBe(true)
      expect(loadEnv({ FIVEM_SERVER_CODE: code }).FIVEM_SERVER_CODE, code).toBe(code)
      const { urls, fn } = appelsFivem()
      expect((await creerStatutServeur({ fetch: fn })(code)).online, code).toBe(true)
      expect(urls, code).toHaveLength(1)
    }
    // Lettres hors ASCII (é, pleine chasse), saut de ligne interne, chemin.
    for (const code of ['ab', 'abcdefghij1234567', 'abc-12', 'abc 12', 'abcé12', 'ａｂｃ123', 'abc\n12', 'abc/..']) {
      expect(ReglagesSchema.safeParse({ ...base, fivem: code }).success, code).toBe(false)
      expect(() => loadEnv({ FIVEM_SERVER_CODE: code }), code).toThrow()
      const { urls, fn } = appelsFivem()
      expect(await creerStatutServeur({ fetch: fn })(code), code).toEqual({ online: false, players: 0, maxPlayers: 0 })
      expect(urls, code).toHaveLength(0)
    }
  })

  it('mis en minuscules à l’enregistrement et à la lecture de la variable', () => {
    const r = ReglagesSchema.safeParse({ ...base, fivem: 'AbC123' })
    expect(r.success && r.data.fivem).toBe('abc123')
    expect(loadEnv({ FIVEM_SERVER_CODE: 'AbC123' }).FIVEM_SERVER_CODE).toBe('abc123')
  })

  it('normalisation : espaces autour retirés, minuscules, null si absent ou hors motif', () => {
    expect(normaliserCodeFivem('  AbC123\n')).toBe('abc123')
    for (const code of [null, undefined, '', '   ', 'ab', 'abc 123', 'abcé12']) expect(normaliserCodeFivem(code), String(code)).toBeNull()
  })

  it('un code déjà enregistré en majuscules est toujours interrogé (en minuscules)', async () => {
    const { urls, fn } = appelsFivem()
    expect((await creerStatutServeur({ fetch: fn })('ABC123')).online).toBe(true)
    expect(urls).toEqual(['https://servers-frontend.fivem.net/api/servers/single/abc123'])
  })
})

describe('SEC-4 — déchiffrement : étiquette de 16 octets et IV de 12 octets exactement', () => {
  const SECRET = 'secret-de-test-'.padEnd(48, 'x')
  const cle = () => Buffer.from(hkdfSync('sha256', SECRET, 'fivem-website-template', 'usage', 32))
  const b64 = (b: Buffer) => b.toString('base64url')

  it('valeur normale : déchiffrée', () => {
    expect(dechiffrer(chiffrer('bonjour', SECRET, 'usage'), SECRET, 'usage')).toBe('bonjour')
  })

  it('étiquette tronquée (12 ou 4 octets) : refusée', () => {
    const [v, iv, tag, chiffre] = chiffrer('bonjour', SECRET, 'usage').split('.')
    for (const n of [12, 4]) {
      const court = b64(Buffer.from(tag!, 'base64url').subarray(0, n))
      expect(() => dechiffrer([v, iv, court, chiffre].join('.'), SECRET, 'usage'), `${n} octets`).toThrow()
    }
  })

  it.each([16, 8])('IV de %i octets (au lieu de 12) : refusé, même correctement chiffré', (n) => {
    const iv = randomBytes(n)
    const c = createCipheriv('aes-256-gcm', cle(), iv)
    c.setAAD(Buffer.from('usage'))
    const chiffre = Buffer.concat([c.update('bonjour', 'utf8'), c.final()])
    const jeton = ['v1', b64(iv), b64(c.getAuthTag()), b64(chiffre)].join('.')
    expect(() => dechiffrer(jeton, SECRET, 'usage')).toThrow('valeur chiffrée illisible')
  })
})

describe('SEC-6 — AUTH_SECRET trivial : avertissement fort, démarrage maintenu', () => {
  let dossier: string
  beforeEach(() => {
    dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'fwt-sec6-'))
  })
  afterEach(() => fs.rmSync(dossier, { recursive: true, force: true }))

  const charger = (secret: string) => {
    const messages: string[] = []
    const s = chargerSecrets(dossier, secret, (m) => void messages.push(m))
    return { s, messages }
  }

  it.each([
    ['un seul caractère répété', 'a'.repeat(32)],
    ['motif court répété', 'abc'.repeat(12)],
    ['motif de 10 répété', '0123456789'.repeat(4)],
    ['peu de caractères distincts', 'aabbaabbabababbbaaabbbabababaabbabab'],
    ['suite de caractères', 'abcdefghijklmnopqrstuvwxyz012345'],
    ['suite de chiffres', '12345678901234567890123456789012'],
    ['trop court (moins de 32 caractères)', 'k3J9xQ2mP7vR4tY8'],
    ['valeur d’exemple', 'my-super-secret-key-for-production-2026'],
    ['valeur d’exemple (change me)', 'Change_Me_Before_Deploying_The_Site!'],
    ['valeur d’exemple (dev-secret, do-not-use)', 'dev-secret-do-not-use-in-production-0001'],
    ['valeur d’exemple (test-secret répété)', 'test-secret-test-secret-test-secret!'],
    ['blocs d’un même caractère répété', 'aaaabbbbccccddddeeeeffff00001111'],
  ])('%s : avertit sans écrire le secret, et démarre', (_nom, secret) => {
    const { s, messages } = charger(secret)
    expect(s.authSecret).toBe(secret)
    const avert = messages.find((m) => m.includes('AUTH_SECRET'))
    expect(avert).toBeDefined()
    expect(avert).toContain('openssl rand -base64 32')
    for (const m of messages) expect(m).not.toContain(secret)
  })

  it.each([
    ['openssl rand -base64 32', randomBytes(32).toString('base64')],
    ['openssl rand -hex 32', randomBytes(32).toString('hex')],
    ['base64url de 48 caractères', randomBytes(36).toString('base64url')],
    // Chiffres seuls, longs et aléatoires : il manque souvent un chiffre (9 ici,
    // 2 dans le second), ce qui ne rend pas le secret devinable.
    ['32 chiffres aléatoires', '63760226453688465116465475654312'],
    ['48 chiffres aléatoires', '793003635719710999081365657374408173173990447700'],
    // Courte suite descendante (76543) par hasard : signalé à tort par la CI.
    ['32 chiffres aléatoires avec une courte suite', '54654237571465612765433223123764'],
    ['64 chiffres tirés au sort', Array.from(randomBytes(64), (o) => String(o % 10)).join('')],
  ])('secret aléatoire (%s) : aucun avertissement', (_nom, secret) => {
    const { messages } = charger(secret)
    expect(messages.filter((m) => m.includes('AUTH_SECRET'))).toEqual([])
  })

  // Générateur semé (mulberry32) : un échec est reproductible avec la même graine.
  const octetsSemes = (graine: number) => {
    let a = graine >>> 0
    const suivant = () => {
      a = (a + 0x6d2b79f5) >>> 0
      let t = a
      t = Math.imul(t ^ (t >>> 15), t | 1)
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
      return ((t ^ (t >>> 14)) >>> 0) & 0xff
    }
    return (n: number) => Buffer.from(Array.from({ length: n }, suivant))
  }

  it('aucun faux positif sur des tirages aléatoires semés (chiffres, hex, base64, base64url)', () => {
    const octets = octetsSemes(0x5ec6)
    const chiffres = (n: number) => {
      let r = ''
      while (r.length < n) for (const o of octets(n)) if (o < 250 && r.length < n) r += String(o % 10)
      return r
    }
    const sortes: [string, () => string][] = [
      ['32 chiffres', () => chiffres(32)],
      ['40 chiffres', () => chiffres(40)],
      ['hex 64', () => octets(32).toString('hex')],
      ['base64 de 32 octets', () => octets(32).toString('base64')],
      ['base64url de 36 octets', () => octets(36).toString('base64url')],
    ]
    for (const [nom, tirer] of sortes) {
      const fautifs: string[] = []
      for (let i = 0; i < 20_000; i++) {
        const secret = tirer()
        if (secretTrivial(secret)) fautifs.push(`${secret} (${raisonsSecretTrivial(secret).join(', ')})`)
      }
      expect(fautifs, nom).toEqual([])
    }
  })
})

describe('Lot D — voisins des lots précédents', () => {
  it('umask 077 posé au démarrage, avant la sauvegarde et les migrations de la base', () => {
    const source = fs.readFileSync(path.join(import.meta.dirname, 'main.ts'), 'utf8')
    const umask = source.indexOf('process.umask(0o077)')
    expect(umask).toBeGreaterThan(0)
    expect(umask).toBeLessThan(source.indexOf('sauvegarderBase('))
    expect(umask).toBeLessThan(source.indexOf('appliquerMigrations('))
  })

  // Effet réel : un serveur lancé sous umask 022 (fichiers 644 par défaut) ne
  // crée que des fichiers lisibles par son seul propriétaire.
  it.skipIf(process.platform === 'win32')(
    'umask 077 effectif : un fichier créé par le serveur démarré n’est lisible que par son propriétaire',
    async () => {
      const { execFileSync } = await import('node:child_process')
      const racine = path.resolve(import.meta.dirname, '..')
      const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'fwt-umask-'))
      try {
        const script = path.join(dossier, 'demarrer.mts')
        fs.writeFileSync(
          script,
          `import fs from 'node:fs'
import path from 'node:path'
import { demarrer } from ${JSON.stringify(path.join(racine, 'server', 'main.ts'))}
const serveur = await demarrer({
  racine: ${JSON.stringify(racine)},
  dev: false,
  sources: async () => ({ sources: { gabarit: async () => '', rendu: async () => async () => ({ html: '', status: 200 }) } }),
  dossierStatique: null,
})
// Comme un envoi d'image (medias.ts) : dossier et fichier créés sans mode explicite.
const envois = path.join(process.env.DATA_DIR, 'uploads')
fs.mkdirSync(envois, { recursive: true })
fs.writeFileSync(path.join(envois, 'image.webp'), 'x')
const mode = (p) => (fs.statSync(p).mode & 0o777).toString(8)
console.log('MODES ' + JSON.stringify({ fichier: mode(path.join(envois, 'image.webp')), dossier: mode(envois) }))
serveur.close()
process.exit(0)
`,
        )
        const env: NodeJS.ProcessEnv = { PATH: process.env.PATH, HOME: process.env.HOME, DATA_DIR: path.join(dossier, 'data'), PORT: '0', HOST: '127.0.0.1' }
        // Dossier courant vide : un .env de développement n'est pas lu.
        const tsx = import.meta.resolve('tsx')
        const sortie = execFileSync('/bin/sh', ['-c', 'umask 022 && exec "$0" --import "$1" "$2"', process.execPath, tsx, script], {
          cwd: dossier,
          env,
          encoding: 'utf8',
          timeout: 60_000,
        })
        const ligne = sortie.split('\n').find((l) => l.startsWith('MODES '))
        expect(ligne, sortie).toBeDefined()
        expect(JSON.parse(ligne!.slice('MODES '.length))).toEqual({ fichier: '600', dossier: '700' })
      } finally {
        fs.rmSync(dossier, { recursive: true, force: true })
      }
    },
    90_000,
  )

  it('la purge quotidienne supprime aussi les vérifications better-auth expirées', async () => {
    const dans = (ms: number) => new Date(Date.now() + ms)
    await db.verification.create({ data: { id: 'v-vieille', identifier: 'etat-oauth', value: 'x', expiresAt: dans(-1000) } })
    await db.verification.create({ data: { id: 'v-active', identifier: 'etat-oauth', value: 'y', expiresAt: dans(600_000) } })
    await purgerSessionsExpirees(db)
    expect((await db.verification.findMany()).map((v) => v.id)).toEqual(['v-active'])
  })

  it('purge des vérifications : expirée à l’instant même supprimée, une milliseconde plus tard gardée', async () => {
    await db.verification.deleteMany()
    const t = new Date('2030-01-01T00:00:00.000Z')
    await db.verification.create({ data: { id: 'v-pile', identifier: 'etat-oauth', value: 'x', expiresAt: t } })
    await db.verification.create({ data: { id: 'v-apres', identifier: 'etat-oauth', value: 'y', expiresAt: new Date(t.getTime() + 1) } })
    await purgerSessionsExpirees(db, t)
    expect((await db.verification.findMany()).map((v) => v.id)).toEqual(['v-apres'])
    await db.verification.deleteMany()
  })

  it('fichiers précompressés .zst jamais servis tels quels', async () => {
    const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'fwt-zst-'))
    try {
      fs.writeFileSync(path.join(dossier, 'index.html.zst'), 'gabarit-zst')
      fs.writeFileSync(path.join(dossier, 'app.js.zst'), 'script-zst')
      const app = creerApp({ db, env: envTest(), secrets: SECRETS_TEST, auth: authSimulee(db), sources: sourcesTest(), dossierStatique: dossier, dev: false })
      fs.mkdirSync(path.join(dossier, 'assets'))
      fs.writeFileSync(path.join(dossier, 'assets', 'app.js.zst'), 'asset-zst')
      for (const chemin of ['/index.html.zst', '/app.js.zst', '/APP.JS.ZST', '/assets/app.js.zst']) {
        // Même quand le navigateur annonce zstd.
        for (const entetes of [{}, { 'Accept-Encoding': 'zstd, br, gzip' }] as Record<string, string>[]) {
          const texte = await (await app.request(chemin, { headers: entetes })).text()
          expect(texte, `${chemin} ${JSON.stringify(entetes)}`).not.toMatch(/-zst$/)
        }
      }
    } finally {
      fs.rmSync(dossier, { recursive: true, force: true })
    }
  })

  it('secret Discord indéchiffrable : averti une fois par démarrage, pas à chaque rechargement', async () => {
    await ecrireReglage(db, CLES.discordClientId, idDiscord(70))
    await ecrireReglage(db, CLES.discordClientSecret, chiffrer('a'.repeat(32), 'autre-secret-'.padEnd(48, 'z'), USAGE_SECRET_DISCORD))
    const espion = vi.spyOn(log, 'warn').mockImplementation(() => {})
    try {
      const auth = creerGestionnaireAuth(db, envTest(), SECRETS_TEST)
      expect(await auth.etatSecretDiscord()).toBe('indechiffrable')
      auth.invalider()
      expect(await auth.etatSecretDiscord()).toBe('indechiffrable')
      auth.invalider()
      expect(await auth.identifiants()).toBeNull()
      expect(espion.mock.calls.filter((a) => String(a[0]).includes('secret Discord'))).toHaveLength(1)
    } finally {
      espion.mockRestore()
    }
  })
})
