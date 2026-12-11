// Adresse du site fixée à l'installation : enregistrée par /setup, puis seule
// source des URL absolues (l'en-tête Host n'est plus lu), modifiable par un
// ADMIN dans les réglages ; SITE_URL prime toujours.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Db } from './db.ts'
import { appTest, creerBaseTest, creerUtilisateur, entetes, envTest } from './test/outils.ts'
import { CLES, ecrireReglage, lireReglageTexte } from './settings.ts'
import { normaliserAdresse } from './adresse-site.ts'

let db: Db
let fermer: () => Promise<void>

beforeEach(async () => {
  ;({ db, fermer } = await creerBaseTest())
})
afterEach(async () => fermer())

type App = ReturnType<typeof appTest>

const robots = async (app: App, url = 'http://localhost/robots.txt') => (await app.request(url)).text()

async function validerCode(app: App, base = 'http://localhost'): Promise<string> {
  const res = await app.request(`${base}/api/setup/code`, {
    method: 'POST',
    headers: { ...entetes(), origin: base },
    body: JSON.stringify({ code: 'ABCD-EFGH' }),
  })
  expect(res.status).toBe(200)
  return (res.headers.get('set-cookie') ?? '').split(';')[0]
}

/** Installation terminée : un propriétaire et le marqueur de l'assistant. */
async function installer(adresse: string | null) {
  const owner = await creerUtilisateur(db, 1, 'OWNER')
  await ecrireReglage(db, CLES.setupOwner, owner.id)
  if (adresse) await ecrireReglage(db, CLES.siteUrl, adresse)
}

describe('normaliserAdresse', () => {
  it('garde l\'origine http(s) et refuse chemin, requête, identifiants et autres protocoles', () => {
    expect(normaliserAdresse(' https://Mon-Serveur.fr/ ')).toBe('https://mon-serveur.fr')
    expect(normaliserAdresse('http://localhost:3000')).toBe('http://localhost:3000')
    expect(normaliserAdresse('https://mon-serveur.fr:443')).toBe('https://mon-serveur.fr')
    for (const v of ['https://x.fr/site', 'https://x.fr/?a=1', 'https://x.fr/#a', 'https://u:p@x.fr', 'ftp://x.fr', 'javascript:alert(1)', 'x.fr', '']) {
      expect(normaliserAdresse(v), v).toBeNull()
    }
  })
})

describe('adresse enregistrée par l\'assistant', () => {
  it('pendant l\'installation : déduite de la requête, puis enregistrée à la validation du code', async () => {
    const app = appTest(db)
    expect(await robots(app, 'http://site.test/robots.txt')).toContain('http://site.test/sitemap.xml')
    expect(await lireReglageTexte(db, CLES.siteUrl)).toBeNull()
    await validerCode(app, 'http://site.test')
    expect(await lireReglageTexte(db, CLES.siteUrl)).toBe('http://site.test')
  })

  it('revalider le code depuis une autre adresse pendant l\'installation la remplace', async () => {
    const app = appTest(db)
    await validerCode(app, 'http://ip.test:3000')
    await validerCode(app, 'http://site.test')
    expect(await lireReglageTexte(db, CLES.siteUrl)).toBe('http://site.test')
  })

  it('la désignation du propriétaire enregistre l\'adresse, ensuite l\'en-tête Host est ignoré', async () => {
    const app = appTest(db)
    await creerUtilisateur(db, 2)
    const cookie = await validerCode(app, 'http://site.test')
    const res = await app.request('http://site.test/api/setup/claim', {
      method: 'POST',
      headers: { ...entetes('u2'), origin: 'http://site.test', cookie },
      body: '{}',
    })
    expect(res.status).toBe(200)
    expect(await lireReglageTexte(db, CLES.siteUrl)).toBe('http://site.test')

    const page = await robots(app, 'http://pirate.test/robots.txt')
    expect(page).toContain('http://site.test/sitemap.xml')
    expect(page).not.toContain('pirate.test')
  })

  it('SITE_URL prime : rien n\'est enregistré et le Host est ignoré même pendant l\'installation', async () => {
    const app = appTest(db, envTest({ SITE_URL: 'https://officiel.test' }))
    expect(await robots(app, 'http://pirate.test/robots.txt')).toContain('https://officiel.test/sitemap.xml')
    await validerCode(app, 'https://officiel.test')
    expect(await lireReglageTexte(db, CLES.siteUrl)).toBeNull()
  })
})

describe('après l\'installation', () => {
  it('liens absolus, sitemap et contrôle d\'origine suivent l\'adresse enregistrée', async () => {
    await installer('https://mon-serveur.test')
    const app = appTest(db)
    expect(await robots(app, 'http://pirate.test/robots.txt')).toContain('https://mon-serveur.test/sitemap.xml')
    const sitemap = await (await app.request('http://pirate.test/sitemap.xml')).text()
    expect(sitemap).toContain('https://mon-serveur.test/')
    expect(sitemap).not.toContain('pirate.test')

    // Une écriture dont l'origine n'est pas l'adresse du site est refusée.
    const ecrire = (origin: string) =>
      app.request('http://pirate.test/api/admin/adresse', {
        method: 'PUT',
        headers: { ...entetes('u1'), origin },
        body: JSON.stringify({ siteUrl: 'https://pirate.test' }),
      })
    expect((await ecrire('http://pirate.test')).status).toBe(403)
    expect(await lireReglageTexte(db, CLES.siteUrl)).toBe('https://mon-serveur.test')
  })

  it('installation antérieure sans adresse enregistrée : repli sur la requête', async () => {
    await installer(null)
    const app = appTest(db)
    expect(await robots(app)).toContain('http://localhost/sitemap.xml')
  })
})

describe('réglage dans l\'administration', () => {
  const lire = (app: App, userId: string) => app.request('/api/admin/adresse', { headers: entetes(userId) })
  const modifier = (app: App, userId: string, siteUrl: string, origin = 'https://mon-serveur.test') =>
    app.request('/api/admin/adresse', {
      method: 'PUT',
      headers: { ...entetes(userId), origin },
      body: JSON.stringify({ siteUrl }),
    })

  it('un ADMIN lit l\'adresse ; le propriétaire enregistre celle d\'où il écrit, journalisée ; les liens suivent aussitôt', async () => {
    await installer(null)
    await creerUtilisateur(db, 2, 'ADMIN')
    const app = appTest(db)
    const vue = await (await lire(app, 'u2')).json()
    expect(vue).toEqual({
      actuelle: 'http://localhost',
      enregistree: null,
      depuisEnv: false,
      callbackDiscord: 'http://localhost/api/auth/callback/discord',
      modifiable: false,
    })

    const res = await modifier(app, 'u1', 'http://LOCALHOST/', 'http://localhost')
    expect(res.status).toBe(200)
    expect((await res.json()).actuelle).toBe('http://localhost')
    expect(await lireReglageTexte(db, CLES.siteUrl)).toBe('http://localhost')
    expect(await robots(app, 'http://pirate.test/robots.txt')).toContain('http://localhost/sitemap.xml')
    const journal = await db.activityLog.findFirst({ where: { entityId: 'site.url' } })
    expect(journal?.userId).toBe('u1')
  })

  it('refuse un EDITOR, une adresse invalide et une adresse fixée par SITE_URL', async () => {
    await installer('https://mon-serveur.test')
    await creerUtilisateur(db, 2, 'EDITOR')
    await creerUtilisateur(db, 3, 'ADMIN')
    const app = appTest(db)
    expect((await lire(app, 'u2')).status).toBe(403)
    expect((await modifier(app, 'u2', 'https://autre.test')).status).toBe(403)
    expect((await modifier(app, 'u3', 'https://mon-serveur.test')).status).toBe(403)
    expect((await modifier(app, 'u1', 'https://autre.test/chemin')).status).toBe(422)
    expect((await modifier(app, 'u1', 'ftp://autre.test')).status).toBe(422)
    expect((await modifier(app, 'u1', 'https://autre.test')).status).toBe(422)
    expect(await lireReglageTexte(db, CLES.siteUrl)).toBe('https://mon-serveur.test')

    const avecEnv = appTest(db, envTest({ SITE_URL: 'https://officiel.test' }))
    expect((await modifier(avecEnv, 'u1', 'https://officiel.test', 'https://officiel.test')).status).toBe(409)
    expect((await (await lire(avecEnv, 'u3')).json()).depuisEnv).toBe(true)
  })
})
