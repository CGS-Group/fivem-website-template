// Cas d'essai de verify-release.mjs, sur un dépôt git jetable.
//   node --test tools/release/
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT = fileURLToPath(new URL('./verify-release.mjs', import.meta.url))
let repo
const sha = {}

function git(...args) {
  return execFileSync('git', ['-C', repo, '-c', 'user.name=essai', '-c', 'user.email=essai@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args], { encoding: 'utf8' }).trim()
}

function commit(version, nom) {
  writeFileSync(join(repo, 'package.json'), JSON.stringify({ name: 'essai', version }, null, 2) + '\n')
  git('add', 'package.json')
  git('commit', '-q', '-m', version)
  sha[nom] = git('rev-parse', 'HEAD')
}

function lancer(tag, commitRef, extra = {}) {
  const sortie = join(repo, '..', `sortie-${Math.random().toString(36).slice(2)}`)
  writeFileSync(sortie, '')
  const env = { ...process.env, GITHUB_OUTPUT: sortie, GITHUB_ACTIONS: '' }
  const args = [SCRIPT, '--tag', tag, '--commit', commitRef, '--main', extra.main ?? 'main', '--repo', repo]
  const r = spawnSync(process.execPath, args, { encoding: 'utf8', env })
  return { code: r.status, out: r.stdout + r.stderr, github: readFileSync(sortie, 'utf8') }
}

before(() => {
  repo = join(mkdtempSync(join(tmpdir(), 'fwt-release-')), 'depot')
  execFileSync('git', ['init', '-q', '-b', 'main', repo])
  commit('1.0.0', 'v100')
  git('tag', 'v1.0.0')
  commit('1.0.1', 'v101')
  commit('1.1.0', 'v110')
  git('tag', '-a', 'v1.1.0', '-m', 'v1.1.0')
  commit('1.2.0-rc.1', 'rc')
  commit('1.2.0', 'v120')
  git('checkout', '-q', '-b', 'a-cote')
  commit('1.3.0', 'horsMain')
  git('checkout', '-q', 'main')
})

after(() => rmSync(join(repo, '..'), { recursive: true, force: true }))

test('version normale sur main, égale à package.json : acceptée', () => {
  const r = lancer('v1.2.0', sha.v120)
  assert.equal(r.code, 0, r.out)
  assert.equal(r.github, `version=1.2.0\nprerelease=false\nsha=${sha.v120}\n`)
})

test('étiquette annotée, objet étiquette donné à la place du commit : résolue vers le commit', () => {
  const objet = git('rev-parse', 'v1.1.0')
  assert.notEqual(objet, sha.v110)
  const r = lancer('v1.1.0', objet)
  assert.equal(r.code, 0, r.out)
  assert.match(r.github, new RegExp(`sha=${sha.v110}`))
})

test('préversion v1.2.0-rc.1 : acceptée et marquée préversion', () => {
  const r = lancer('v1.2.0-rc.1', sha.rc)
  assert.equal(r.code, 0, r.out)
  assert.equal(r.github, `version=1.2.0-rc.1\nprerelease=true\nsha=${sha.rc}\n`)
})

for (const tag of ['vtest', 'v1', 'v1.2', '1.2.0', 'v01.2.0', 'v1.2.0+build.5', 'v1.2.0-', 'v1.2.0-rc..1', 'v1.2.0 ']) {
  test(`étiquette non semver « ${tag} » : refusée`, () => {
    const r = lancer(tag, sha.v120)
    assert.equal(r.code, 1, r.out)
    assert.match(r.out, /n'est pas une version semver valide/)
    assert.equal(r.github, '')
  })
}

test('commit hors de main : refusé', () => {
  const r = lancer('v1.3.0', sha.horsMain)
  assert.equal(r.code, 1, r.out)
  assert.match(r.out, /n'est pas sur main/)
})

test('version différente de package.json : refusée', () => {
  const r = lancer('v1.2.1', sha.v120)
  assert.equal(r.code, 1, r.out)
  assert.match(r.out, /diffère de celle de l'étiquette/)
})

test('version plus ancienne que la dernière publiée : refusée (latest reculerait)', () => {
  const r = lancer('v1.0.1', sha.v101)
  assert.equal(r.code, 1, r.out)
  assert.match(r.out, /v1\.1\.0 est déjà publiée/)
})

test('branche principale absente : erreur', () => {
  const r = lancer('v1.2.0', sha.v120, { main: 'origin/main' })
  assert.equal(r.code, 2, r.out)
  assert.match(r.out, /branche principale introuvable/)
})
