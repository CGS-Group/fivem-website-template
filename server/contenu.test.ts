// Contenu éditable : schémas et contenu par défaut valides, brouillon,
// publication, révisions, restauration, journal, purge des caches et API
// publique du contenu.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Db } from './db.ts'
import { appTest, creerBaseTest, creerUtilisateur, entetes, sourcesTest } from './test/outils.ts'
import { purgerCacheSsr } from './ssr.ts'
import { CLES_CONTENU, completer, validerContenu } from './contenu/service.ts'
import { REVISIONS_MAX } from './routes/contenu-admin.ts'
import { SCHEMAS } from '../src/content/schemas.ts'
import { DEFAULTS } from '../src/content/defaults.ts'
import { sectionsPourChemin } from '../src/content/pages.ts'

describe('schémas et contenu par défaut', () => {
  it.each(CLES_CONTENU)('le contenu par défaut de « %s » respecte son schéma', (cle) => {
    const r = SCHEMAS[cle].safeParse(DEFAULTS[cle])
    expect(r.success, JSON.stringify(r.error?.issues.slice(0, 3))).toBe(true)
  })

  it('chaque section du site a une entrée', () => {
    expect(CLES_CONTENU).toEqual(
      expect.arrayContaining(['reglages', 'navbar', 'hero', 'features', 'lore', 'legal-illegal', 'activities', 'gallery', 'cta', 'faq', 'footer', 'cgu', 'mentions-legales', 'confidentialite']),
    )
  })

  it('les champs absents sont complétés par le contenu par défaut', () => {
    const r = validerContenu('hero', { titre: 'Nouveau titre' })
    expect(r.ok && r.data.titre).toBe('Nouveau titre')
    expect(r.ok && r.data.sousTitre).toBe(DEFAULTS.hero.sousTitre)
    // Les listes remplacent la valeur par défaut (pas de fusion élément par élément).
    expect(completer({ a: [1, 2], b: { c: 1, d: 2 } }, { a: [3], b: { c: 5 } })).toEqual({ a: [3], b: { c: 5, d: 2 } })
  })

  it('un champ retiré du schéma (ex. reglages.boutique) reste toléré puis ignoré', () => {
    const r = validerContenu('reglages', { ...DEFAULTS.reglages, nom: 'Mon serveur', boutique: 'https://boutique.example.com' })
    expect(r.ok).toBe(true)
    expect(r.ok && r.data.nom).toBe('Mon serveur')
    expect(r.ok && 'boutique' in r.data).toBe(false)
  })

  it('refuse un lien dangereux, une image inconnue ou un texte trop long', () => {
    const lien = validerContenu('hero', { boutonDiscordHref: 'javascript:alert(1)' })
    expect(lien.ok).toBe(false)
    expect(!lien.ok && lien.issues[0].chemin).toBe('boutonDiscordHref')
    expect(validerContenu('hero', { image: 'https://exemple.invalid/x.png' }).ok).toBe(false)
    expect(validerContenu('hero', { image: '/uploads/../../secrets.json' }).ok).toBe(false)
    expect(validerContenu('hero', { image: `/uploads/${'a'.repeat(32)}.webp` }).ok).toBe(true)
    expect(validerContenu('hero', { titre: 'x'.repeat(5000) }).ok).toBe(false)
    expect(validerContenu('features', { elements: [{ ...DEFAULTS.features.elements[0], icone: 'inconnue' }] }).ok).toBe(false)
  })

  it('assainit le document d\'une page légale (profil « legal »)', () => {
    const r = validerContenu('cgu', {
      document: {
        type: 'doc',
        content: [
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Titre' }] },
          { type: 'paragraph', content: [
            { type: 'text', text: 'piège', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] },
            { type: 'text', text: 'contact', marks: [{ type: 'link', attrs: { href: 'mailto:{{contact}}' } }] },
          ] },
          { type: 'image', attrs: { src: 'https://exemple.invalid/x.png' } },
        ],
      },
    })
    expect(r.ok).toBe(true)
    const json = JSON.stringify(r.ok && r.data.document)
    expect(json).not.toContain('javascript:')
    expect(json).not.toContain('"image"')
    expect(json).toContain('mailto:{{contact}}')
  })

  it('chaque page publique ne reçoit que les sections qu\'elle affiche', () => {
    expect(sectionsPourChemin('/')).toContain('hero')
    expect(sectionsPourChemin('/cgu')).toEqual(['cgu', 'footer'])
    expect(sectionsPourChemin('/reglement/general')).toEqual(['footer'])
    expect(sectionsPourChemin('/inconnue')).toEqual([])
  })
})

describe('publication du contenu', () => {
  let db: Db
  let fermer: () => Promise<void>
  let app: ReturnType<typeof appTest>
  const compteur = { n: 0 }

  beforeAll(async () => {
    ;({ db, fermer } = await creerBaseTest())
    app = appTest(db, undefined, sourcesTest(compteur))
    await creerUtilisateur(db, 2, 'EDITOR')
    await creerUtilisateur(db, 3, 'ADMIN')
  })
  afterAll(async () => fermer())

  const envoyer = (chemin: string, corps: unknown, methode = 'POST', u = 'u2') =>
    app.request(chemin, { method: methode, headers: entetes(u), body: corps === undefined ? undefined : JSON.stringify(corps) })
  const lire = async (chemin: string, u = 'u2') => (await app.request(chemin, { headers: entetes(u) })).json()

  it('brouillon, publication, révision, restauration, journal et purge du cache', async () => {
    // État initial : contenu par défaut, rien de personnalisé.
    const initial = await lire('/api/admin/contenu/hero')
    expect(initial).toMatchObject({ personnalise: false, brouillon: null, publie: DEFAULTS.hero })

    // Page d'accueil en cache.
    purgerCacheSsr()
    await app.request('/')
    await app.request('/')
    expect(compteur.n).toBe(1)

    // Brouillon : n'affecte pas le site.
    const brouillon = { ...DEFAULTS.hero, titre: 'Brouillon' }
    expect((await envoyer('/api/admin/contenu/hero/brouillon', { data: brouillon }, 'PUT')).status).toBe(200)
    expect((await lire('/api/admin/contenu/hero')).brouillon.titre).toBe('Brouillon')
    await app.request('/')
    expect(compteur.n).toBe(1)

    // Invalide : 422 avec le chemin du champ.
    const refus = await envoyer('/api/admin/contenu/hero/publier', { data: { ...brouillon, boutonJouerHref: 'javascript:x' } })
    expect(refus.status).toBe(422)
    expect((await refus.json()).details[0].chemin).toBe('boutonJouerHref')

    // Publication : version publiée, brouillon effacé, site recalculé.
    expect((await envoyer('/api/admin/contenu/hero/publier', { data: { ...brouillon, titre: 'Version 1' }, message: 'v1' })).status).toBe(200)
    const html = await (await app.request('/')).text()
    expect(compteur.n).toBe(2)
    expect(html).toContain('Version 1')
    const apres = await lire('/api/admin/contenu/hero')
    expect(apres).toMatchObject({ personnalise: true, brouillon: null, publiePar: { id: 'u2' } })
    expect(apres.publie.titre).toBe('Version 1')

    // API publique du contenu.
    const publique = await (await app.request('/api/public/contenu?cles=hero,footer')).json()
    expect(publique.sections.hero.titre).toBe('Version 1')
    expect(publique.reglages).toBeUndefined() // les réglages arrivent avec la page (AppData)
    expect((await app.request('/api/public/contenu?cles=inconnue')).status).toBe(422)

    // Deuxième version puis restauration de la première.
    await envoyer('/api/admin/contenu/hero/publier', { data: { ...brouillon, titre: 'Version 2' } })
    const { revisions } = await lire('/api/admin/contenu/hero/revisions')
    expect(revisions.map((r: { message: string | null }) => r.message)).toEqual([null, 'v1'])
    const v1 = await db.contentRevision.findUniqueOrThrow({ where: { id: revisions[1].id } })
    expect((v1.data as { titre: string }).titre).toBe('Version 1')
    expect((await envoyer(`/api/admin/contenu/hero/revisions/${revisions[1].id}/restaurer`, {})).status).toBe(200)
    expect((await lire('/api/admin/contenu/hero')).publie.titre).toBe('Version 1')
    expect(await db.contentRevision.count({ where: { sectionKey: 'hero' } })).toBe(3)
    expect((await (await app.request('/api/public/contenu?cles=hero')).json()).sections.hero.titre).toBe('Version 1')

    // Une révision d'une autre section n'est pas restaurable ici.
    expect((await envoyer(`/api/admin/contenu/footer/revisions/${revisions[1].id}/restaurer`, {})).status).toBe(404)

    // Réglages : réservés aux administrateurs.
    expect((await envoyer('/api/admin/contenu/reglages/publier', { data: { nom: 'Autre' } })).status).toBe(403)
    expect((await envoyer('/api/admin/contenu/reglages/publier', { data: { nom: 'Autre RP' } }, 'POST', 'u3')).status).toBe(200)
    expect(await (await app.request('/cgu')).text()).toContain('Autre RP')
    const tableau = await lire('/api/admin/contenu')
    expect(tableau.sections.some((s: { cle: string }) => s.cle === 'reglages')).toBe(false)
    expect((await lire('/api/admin/contenu', 'u3')).sections.some((s: { cle: string }) => s.cle === 'reglages')).toBe(true)

    const actions = (await db.activityLog.findMany({ orderBy: { createdAt: 'asc' } })).map((l) => `${l.action}:${l.entityType}:${l.entityId}`)
    expect(actions).toEqual([
      'UPDATED:CONTENT:hero',
      'PUBLISHED:CONTENT:hero',
      'PUBLISHED:CONTENT:hero',
      'RESTORED:CONTENT:hero',
      'PUBLISHED:SETTINGS:reglages',
    ])
  })

  it(`ne garde que les ${REVISIONS_MAX} dernières révisions`, async () => {
    for (let i = 0; i < REVISIONS_MAX + 3; i++) {
      await db.contentRevision.create({ data: { sectionKey: 'hero', data: DEFAULTS.hero, createdAt: new Date(2000, 0, 1, 0, i) } })
    }
    await envoyer('/api/admin/contenu/hero/publier', { data: DEFAULTS.hero })
    expect(await db.contentRevision.count({ where: { sectionKey: 'hero' } })).toBe(REVISIONS_MAX)
  })

  it('un contenu publié devenu invalide en base est remplacé par le contenu par défaut', async () => {
    await db.contentSection.update({ where: { key: 'hero' }, data: { published: { titre: 42 } } })
    await envoyer('/api/admin/contenu/faq/brouillon', { data: DEFAULTS.faq }, 'PUT') // n'importe quelle écriture… ne purge pas
    await envoyer('/api/admin/contenu/faq/publier', { data: DEFAULTS.faq }) // … une publication purge
    const publique = await (await app.request('/api/public/contenu?cles=hero')).json()
    expect(publique.sections.hero).toEqual(DEFAULTS.hero)
  })

  it('des réglages publiés avec l\'ancien champ boutique restent affichés, sans ce champ', async () => {
    const enBase = { ...DEFAULTS.reglages, nom: 'Serveur enregistré', boutique: 'https://boutique.example.com' }
    await db.contentSection.upsert({ where: { key: 'reglages' }, create: { key: 'reglages', published: enBase }, update: { published: enBase } })
    await envoyer('/api/admin/contenu/faq/publier', { data: DEFAULTS.faq }) // purge le cache
    const page = await (await app.request('/')).text()
    expect(page).toContain('Serveur enregistré')
    expect(page).not.toContain('boutique.example.com')
  })
})
