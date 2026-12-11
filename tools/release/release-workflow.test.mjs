// Réglages de .github/workflows/release.yml qu'aucun autre test n'exerce
// (le workflow ne tourne qu'à une vraie publication).
//   node --test tools/release/*.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const RELEASE = readFileSync(join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '.github', 'workflows', 'release.yml'), 'utf8')

/** Bloc d'un job (de « <nom>: » au job suivant). */
function job(nom) {
  const m = RELEASE.match(new RegExp(`\\n  ${nom}:\\n([\\s\\S]*?)(?=\\n  [a-z][\\w-]*:\\n|$)`))
  assert.ok(m, `job ${nom} introuvable`)
  return m[1]
}

/** Permissions d'un job : { nom: valeur }. */
function permissions(bloc) {
  const m = bloc.match(/\n    permissions:\n((?: {6}[\w-]+: \w+\n)+)/)
  assert.ok(m, 'permissions introuvables')
  return Object.fromEntries(m[1].trim().split('\n').map((l) => l.trim().split(': ')))
}

test('attester : seulement les permissions de la signature (aucune lecture du dépôt)', () => {
  const attester = job('attester')
  // Sans checkout ni lecture du dépôt, contents: read ne sert à rien.
  assert.doesNotMatch(attester, /actions\/checkout@/)
  assert.deepEqual(permissions(attester), { 'packages': 'write', 'id-token': 'write', 'attestations': 'write' })
})

test('empreintes des images (digests-*) gardées 7 jours : « publier » reste relançable après une longue approbation', () => {
  const build = job('build')
  const m = build.match(/name: digests-\$\{\{ matrix\.arch \}\}[\s\S]*?retention-days: (\d+)/)
  assert.ok(m, 'artefact digests-* introuvable')
  assert.equal(Number(m[1]), 7)
})
