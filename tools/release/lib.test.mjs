// Cas d'essai de lib.mjs : recul de « latest » sur les étiquettes distantes,
// et contrôle de l'environnement « release » (réponses d'API simulées).
//   node --test tools/release/*.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Refus, etiquettesLsRemote, refuserSiPlusRecente, evaluerEnvironnement } from './lib.mjs'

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
