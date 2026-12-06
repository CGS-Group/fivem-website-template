import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import {
  DUREE_CACHE_STATUT_MS,
  HOTE_FIVEM,
  STATUT_INDISPONIBLE,
  creerStatutServeur,
  lireReponseFivem,
} from './statut-serveur.ts'
import { creerApp } from './app.ts'
import { SECRETS_TEST, authSimulee, creerBaseTest, envTest, sourcesTest } from './test/outils.ts'
import type { Db } from './db.ts'

const CODE = 'abc123'
const reponseFivem = (data: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify({ EndPoint: CODE, Data: data }), { status: 200, ...init })

/** fetch simulé qui enregistre ses appels. */
function fetchSimule(reponse: () => Promise<Response> | Response) {
  const appels: { url: string; init?: RequestInit }[] = []
  const fn = (async (url: string | URL | Request, init?: RequestInit) => {
    appels.push({ url: String(url), init })
    return reponse()
  }) as typeof fetch
  return { fn, appels }
}

describe('statut du serveur FiveM', () => {
  it('interroge uniquement l’hôte fixe de cfx.re, sans suivre de redirection', async () => {
    const { fn, appels } = fetchSimule(() => reponseFivem({ clients: 12, sv_maxclients: 64 }))
    const statut = await creerStatutServeur({ fetch: fn })(CODE)
    expect(statut).toEqual({ online: true, players: 12, maxPlayers: 64 })
    expect(appels).toHaveLength(1)
    const url = new URL(appels[0].url)
    expect(url.protocol).toBe('https:')
    expect(url.host).toBe(HOTE_FIVEM)
    expect(url.pathname).toBe(`/api/servers/single/${CODE}`)
    expect(url.search).toBe('')
    expect(appels[0].init?.redirect).toBe('error')
    expect(appels[0].init?.signal).toBeInstanceOf(AbortSignal)
  })

  it.each([
    ['vide', ''],
    ['trop court', 'abc'],
    ['trop long', 'abcdefghijk'],
    ['majuscules', 'ABC123'],
    ['chemin', '../x'],
    ['hôte', 'evil.com'],
    ['requête', 'abc?x=1'],
    ['espace', 'abc 12'],
    ['barre', 'ab/cd'],
  ])('refuse un code invalide (%s) sans aucun appel réseau', async (_nom, code) => {
    const { fn, appels } = fetchSimule(() => reponseFivem({ clients: 1 }))
    expect(await creerStatutServeur({ fetch: fn })(code)).toEqual(STATUT_INDISPONIBLE)
    expect(appels).toHaveLength(0)
  })

  it('garde le statut 60 s en mémoire, puis interroge de nouveau', async () => {
    let t = 1_000_000
    let joueurs = 5
    const { fn, appels } = fetchSimule(() => reponseFivem({ clients: joueurs, sv_maxclients: 32 }))
    const statut = creerStatutServeur({ fetch: fn, maintenant: () => t })
    expect((await statut(CODE)).players).toBe(5)
    joueurs = 9
    t += DUREE_CACHE_STATUT_MS - 1
    expect((await statut(CODE)).players).toBe(5)
    expect(appels).toHaveLength(1)
    t += 2
    expect((await statut(CODE)).players).toBe(9)
    expect(appels).toHaveLength(2)
  })

  it('met en commun les requêtes simultanées et garde aussi un échec en cache', async () => {
    let t = 0
    const { fn, appels } = fetchSimule(() => new Response('erreur', { status: 503 }))
    const statut = creerStatutServeur({ fetch: fn, maintenant: () => t })
    const resultats = await Promise.all([statut(CODE), statut(CODE), statut(CODE)])
    expect(resultats.every((r) => r.online === false)).toBe(true)
    expect(appels).toHaveLength(1)
    t += 1000
    await statut(CODE)
    expect(appels).toHaveLength(1)
  })

  it('abandonne après le délai d’expiration et répond « indisponible »', async () => {
    const fn = ((_url: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        // Ne répond jamais : seul le signal d'abandon termine la requête.
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason))
      })) as unknown as typeof fetch
    const debut = Date.now()
    const statut = await creerStatutServeur({ fetch: fn, delaiMs: 50 })(CODE)
    expect(statut).toEqual(STATUT_INDISPONIBLE)
    expect(Date.now() - debut).toBeLessThan(2000)
  })

  it('répond « indisponible » sur réseau en échec, JSON invalide ou réponse trop grosse', async () => {
    const echec = fetchSimule(() => Promise.reject(new Error('réseau')))
    expect(await creerStatutServeur({ fetch: echec.fn })(CODE)).toEqual(STATUT_INDISPONIBLE)
    const invalide = fetchSimule(() => new Response('<html>', { status: 200 }))
    expect(await creerStatutServeur({ fetch: invalide.fn })(CODE)).toEqual(STATUT_INDISPONIBLE)
    const enorme = fetchSimule(() => new Response('{}', { status: 200, headers: { 'content-length': String(10 * 1024 * 1024) } }))
    expect(await creerStatutServeur({ fetch: enorme.fn })(CODE)).toEqual(STATUT_INDISPONIBLE)
  })

  it('réduit la réponse aux trois champs affichés et ignore les valeurs aberrantes', () => {
    expect(lireReponseFivem({ Data: { clients: 3, sv_maxclients: 48, hostname: 'x', players: [{ name: 'a' }] } })).toEqual({
      online: true,
      players: 3,
      maxPlayers: 48,
    })
    expect(lireReponseFivem({ Data: { clients: -4, sv_maxclients: 'beaucoup' } })).toEqual({ online: true, players: 0, maxPlayers: 0 })
    expect(lireReponseFivem({ error: 'not found' })).toBeNull()
    expect(lireReponseFivem(null)).toBeNull()
  })
})

describe('route /api/public/server-status', () => {
  let db: Db
  let fermer: () => Promise<void>
  beforeAll(async () => {
    ;({ db, fermer } = await creerBaseTest())
  })
  afterAll(async () => fermer())

  const app = (vars: Record<string, string>, statutServeur: (code: string | null | undefined) => Promise<unknown>) =>
    creerApp({
      db,
      env: envTest(vars),
      secrets: SECRETS_TEST,
      auth: authSimulee(db),
      sources: sourcesTest(),
      dossierStatique: null,
      dev: false,
      statutServeur: statutServeur as never,
    })

  it('utilise le code configuré et renvoie seulement les champs affichés, en cache public 60 s', async () => {
    const statut = vi.fn(async () => ({ online: true, players: 7, maxPlayers: 20, secret: 'non' }))
    const res = await app({ FIVEM_SERVER_CODE: 'xyz789' }, statut).request('/api/public/server-status')
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('public, max-age=60')
    expect(await res.json()).toEqual({ online: true, players: 7, maxPlayers: 20 })
    expect(statut).toHaveBeenCalledWith('xyz789')
  })

  it('sans variable, lit le code dans les réglages du site', async () => {
    const statut = vi.fn(async () => STATUT_INDISPONIBLE)
    const res = await app({}, statut).request('/api/public/server-status')
    expect(await res.json()).toEqual(STATUT_INDISPONIBLE)
    expect(statut).toHaveBeenCalledTimes(1)
    const code = statut.mock.calls[0] as unknown as [string]
    expect(typeof code[0]).toBe('string')
  })
})
