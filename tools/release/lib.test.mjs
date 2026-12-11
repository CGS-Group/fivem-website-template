// Cas d'essai de lib.mjs : recul de « latest » sur les étiquettes distantes,
// contrôle de l'environnement « release » (réponses d'API simulées),
// annotations reproductibles de l'index et garde-fou d'une version publiée.
//   node --test tools/release/*.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  Erreur,
  Refus,
  annotationsIndex,
  deciderPublication,
  etiquettesLsRemote,
  evaluerEnvironnement,
  lireInspection,
  refuserSiPlusRecente,
} from './lib.mjs'

const LS_REMOTE = [
  `${'a'.repeat(40)}\trefs/tags/v1.0.0`,
  `${'b'.repeat(40)}\trefs/tags/v1.0.0^{}`,
  `${'c'.repeat(40)}\trefs/tags/v1.1.0`,
  `${'d'.repeat(40)}\trefs/tags/v1.1.0^{}`,
  `${'e'.repeat(40)}\trefs/tags/v2.0.0-rc.1`,
  `${'f'.repeat(40)}\trefs/tags/vtest`,
  '',
].join('\n')

test('ls-remote : noms d\'étiquettes sans doublon ni « ^{} »', () => {
  assert.deepEqual(etiquettesLsRemote(LS_REMOTE).sort(), ['v1.0.0', 'v1.1.0', 'v2.0.0-rc.1', 'vtest'])
})

test('course entre étiquettes : v1.0.5 approuvée après la sortie de v1.1.0 : refusée', () => {
  assert.throws(() => refuserSiPlusRecente('v1.0.5', etiquettesLsRemote(LS_REMOTE)), (e) => e instanceof Refus && /v1\.1\.0 est déjà publiée/.test(e.message))
})

test('version la plus récente, ou égale à la sienne : acceptée', () => {
  refuserSiPlusRecente('v1.2.0', etiquettesLsRemote(LS_REMOTE))
  refuserSiPlusRecente('v1.1.0', etiquettesLsRemote(LS_REMOTE))
})

test('une préversion plus récente ne bloque pas une stable ; une préversion n\'est jamais bloquée', () => {
  refuserSiPlusRecente('v1.9.0', etiquettesLsRemote(LS_REMOTE))
  refuserSiPlusRecente('v1.0.1-rc.1', etiquettesLsRemote(LS_REMOTE))
})

test('environnement absent (404) : refus', () => {
  assert.throws(() => evaluerEnvironnement(404, '{"message":"Not Found"}'), (e) => e instanceof Refus && /n'existe pas/.test(e.message) && /Releasing/.test(e.message))
})

test('environnement sans règle : refus', () => {
  assert.throws(() => evaluerEnvironnement(200, '{"name":"release","protection_rules":[]}'), /n'exige aucun approbateur/)
})

test('environnement avec seulement un délai ou une règle de branches : refus', () => {
  const corps = JSON.stringify({ name: 'release', protection_rules: [{ id: 1, type: 'wait_timer', wait_timer: 5 }, { id: 2, type: 'branch_policy' }] })
  assert.throws(() => evaluerEnvironnement(200, corps), /n'exige aucun approbateur/)
})

test('required_reviewers sans aucun approbateur désigné : refus', () => {
  const corps = JSON.stringify({ name: 'release', protection_rules: [{ id: 1, type: 'required_reviewers', reviewers: [] }] })
  assert.throws(() => evaluerEnvironnement(200, corps), /n'exige aucun approbateur/)
})

test('environnement avec required_reviewers : accepté', () => {
  const corps = JSON.stringify({
    name: 'release',
    protection_rules: [{ id: 1, type: 'required_reviewers', prevent_self_review: false, reviewers: [{ type: 'User', reviewer: { login: 'mainteneur' } }] }],
  })
  assert.deepEqual(evaluerEnvironnement(200, corps), { approbateurs: 1 })
})

test('erreur d\'API (403, 500) ou réponse illisible : refus', () => {
  assert.throws(() => evaluerEnvironnement(403, '{}'), /HTTP 403/)
  assert.throws(() => evaluerEnvironnement(500, ''), /HTTP 500/)
  assert.throws(() => evaluerEnvironnement(200, '<html>'), /illisible/)
})

const ENTREE = {
  version: '1.2.3',
  revision: '0d4e0521efdaf1c9989f3753412696f87ac03070',
  dateCommit: 1765454400,
  serveur: 'https://github.com',
  depot: 'CGS-Group/fivem-website-template',
}

test('annotations : « created » = date du commit en UTC, triées, préfixe index:', () => {
  const a = annotationsIndex(ENTREE)
  assert.deepEqual(a, [
    'index:org.opencontainers.image.created=2025-12-11T12:00:00.000Z',
    'index:org.opencontainers.image.description=Ready-to-use website for your FiveM server: server-rendered public site, built-in admin panel, Discord login, one Docker container with zero required config.',
    'index:org.opencontainers.image.licenses=NOASSERTION',
    'index:org.opencontainers.image.revision=0d4e0521efdaf1c9989f3753412696f87ac03070',
    'index:org.opencontainers.image.source=https://github.com/CGS-Group/fivem-website-template',
    'index:org.opencontainers.image.title=fivem-website-template',
    'index:org.opencontainers.image.url=https://github.com/CGS-Group/fivem-website-template',
    'index:org.opencontainers.image.version=1.2.3',
  ])
})

test('annotations : indépendantes de l\'heure d\'exécution (reproductibles)', () => {
  const premiere = annotationsIndex(ENTREE)
  const DateReelle = globalThis.Date
  try {
    // Horloge décalée d'un jour : seule la date du commit compte.
    globalThis.Date = class extends DateReelle {
      constructor(...args) {
        super(...(args.length ? args : [DateReelle.now() + 86400000]))
      }
    }
    assert.deepEqual(annotationsIndex(ENTREE), premiere)
  } finally {
    globalThis.Date = DateReelle
  }
})

test('annotations : préversion acceptée, entrées invalides refusées', () => {
  assert.ok(annotationsIndex({ ...ENTREE, version: '1.2.0-rc.1' }).includes('index:org.opencontainers.image.version=1.2.0-rc.1'))
  for (const mauvais of [
    { version: 'v1.2.3' },
    { version: '1.2' },
    { revision: 'abc' },
    { dateCommit: -1 },
    { dateCommit: 1.5 },
    { dateCommit: '1765454400' },
    { serveur: 'http://github.com' },
    { serveur: 'https://github.com/' },
    { depot: 'pas-de-proprietaire' },
    { depot: 'a/b\nindex:x=y' },
  ]) {
    assert.throws(() => annotationsIndex({ ...ENTREE, ...mauvais }), Erreur, JSON.stringify(mauvais))
  }
})

const D1 = `sha256:${'1'.repeat(64)}`
const D2 = `sha256:${'2'.repeat(64)}`

test('inspection du registre : empreinte existante, absente, ou erreur', () => {
  const ref = 'ghcr.io/o/i:1.2.3'
  const lire = (statut, sortie, erreur) => lireInspection({ ref, statut, sortie, erreur })
  assert.equal(lire(0, JSON.stringify({ digest: D1, manifests: [] }), ''), D1)
  assert.throws(() => lire(1, '', 'ERROR: unauthorized: authentication required'), Erreur)
  assert.throws(() => lire(1, '', 'dial tcp: i/o timeout'), Erreur)
  assert.throws(() => lire(null, '', ''), Erreur)
  assert.throws(() => lire(0, 'pas du json', ''), Erreur)
  assert.throws(() => lire(0, JSON.stringify({ digest: 'sha256:court' }), ''), Erreur)
})

test('inspection du registre : « absente » seulement pour le manifeste demandé', () => {
  const ref = 'ghcr.io/o/i:1.2.3'
  const lire = (erreur) => lireInspection({ ref, statut: 1, sortie: '', erreur })
  // Étiquette manquante : message de buildx (résolveur containerd) sur la référence demandée.
  for (const erreur of [
    'ERROR: ghcr.io/o/i:1.2.3: not found\n',
    'ghcr.io/o/i:1.2.3: not found',
    'WARNING: avertissement sans rapport\nERROR: ghcr.io/o/i:1.2.3: not found\n',
    'ERROR: ghcr.io/o/i:1.2.3: manifest unknown',
    'ERROR: ghcr.io/o/i:1.2.3: MANIFEST_UNKNOWN: manifest unknown',
  ]) {
    assert.equal(lire(erreur), null, erreur)
  }
  // Toute autre erreur, même avec « not found » ou « manifest unknown » : échec.
  for (const erreur of [
    'ERROR: MANIFEST_UNKNOWN: manifest unknown',
    'ERROR: ghcr.io/o/i:9.9.9: not found',
    'ERROR: ghcr.io/o/i:1.2.3-rc.1: not found',
    'ERROR: ghcr.io/o/i:1.2.: not found',
    'ERROR: failed to authorize: failed to fetch oauth token: token endpoint not found',
    'ERROR: unexpected status from HEAD request to https://ghcr.io/v2/o/i/manifests/1.2.3: 404 Not Found',
    '404 page not found',
    'ERROR: dial tcp: lookup ghcr.io: no such host (not found)',
    'ERROR: ghcr.io/o/i:1.2.3: not found\nERROR: et une autre erreur',
    'ERROR: ghcr.io/o/i:1.2.3: not found: blob sha256:abc',
    '',
  ]) {
    assert.throws(() => lire(erreur), Erreur, erreur)
  }
  // Une référence ressemblante ne passe pas (points du nom échappés).
  assert.throws(() => lireInspection({ ref: 'ghcr.io/o/i:1.2.3', statut: 1, sortie: '', erreur: 'ERROR: ghcrXio/o/i:1.2.3: not found' }), Erreur)
})

test('garde-fou : nouvelle version, même contenu (relance), contenu différent (refus)', () => {
  assert.equal(deciderPublication(D1, null), 'nouvelle')
  assert.equal(deciderPublication(D1, D1), 'identique')
  assert.throws(() => deciderPublication(D1, D2), (e) => e instanceof Refus && /Re-run failed jobs/.test(e.message))
  assert.throws(() => deciderPublication('sha256:court', null), Erreur)
})
