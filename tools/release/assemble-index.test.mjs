// Cas d'essai de assemble-index.sh, index-annotations.mjs et
// check-existing-index.mjs, sur un dépôt git jetable et avec un faux
// « docker » (aucun registre) : ordre des opérations, garde-fou d'une version
// déjà publiée, reproductibilité. Le vrai assemblage contre un registre est
// exercé par le job « docker » de ci.yml.
//   node --test tools/release/*.test.mjs
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ICI = fileURLToPath(new URL('.', import.meta.url))
const IMAGE = 'ghcr.io/o/image'
const VERSION = '1.2.3'
const AMD = 'a'.repeat(64)
const ARM = 'b'.repeat(64)
// Octets exacts que le faux « imagetools create --dry-run » affiche.
const INDEX = '{\n  "schemaVersion": 2,\n  "manifests": []\n}'
const ATTENDUE = `sha256:${createHash('sha256').update(INDEX).digest('hex')}`
const AUTRE = `sha256:${'c'.repeat(64)}`

let racine, repo, commit, bin

// Faux docker : journalise ses arguments ; « inspect » répond selon l'état
// (index poussé, étiquette existante FAKE_EXISTING, erreur FAKE_INSPECT_ERROR,
// sinon « not found »).
const FAUX_DOCKER = `#!/usr/bin/env bash
echo "$*" >> "$FAKE_DIR/log"
manifest() { printf '{"digest":"%s","manifests":[{"platform":{"os":"linux","architecture":"amd64"}},{"platform":{"os":"unknown","architecture":"unknown"}},{"platform":{"os":"linux","architecture":"arm64"}}]}\\n' "$1"; }
case "$*" in
  "buildx imagetools create --dry-run "*) printf '%s\\n' "$FAKE_INDEX" ;;
  "buildx imagetools create "*) echo pushed > "$FAKE_DIR/pushed" ;;
  "buildx imagetools inspect "*)
    if [ -f "$FAKE_DIR/pushed" ]; then manifest "$FAKE_PUSHED_DIGEST"
    elif [ -n "\${FAKE_INSPECT_ERROR:-}" ]; then echo "$FAKE_INSPECT_ERROR" >&2; exit 1
    elif [ -n "\${FAKE_EXISTING:-}" ]; then manifest "$FAKE_EXISTING"
    else echo "ERROR: $4: not found" >&2; exit 1
    fi ;;
  *) echo "unexpected: $*" >&2; exit 3 ;;
esac
`

before(() => {
  racine = mkdtempSync(join(tmpdir(), 'fwt-index-'))
  repo = join(racine, 'depot')
  execFileSync('git', ['init', '-q', '-b', 'main', repo])
  writeFileSync(join(repo, 'f'), 'x\n')
  const env = { ...process.env, GIT_COMMITTER_DATE: '2025-12-11T12:00:00Z', GIT_AUTHOR_DATE: '2025-12-11T11:00:00Z' }
  const g = (...a) => execFileSync('git', ['-C', repo, '-c', 'user.name=essai', '-c', 'user.email=essai@example.invalid', '-c', 'commit.gpgsign=false', ...a], { encoding: 'utf8', env }).trim()
  g('add', 'f')
  g('commit', '-q', '-m', 'essai')
  commit = g('rev-parse', 'HEAD')
  bin = join(racine, 'bin')
  mkdirSync(bin)
  writeFileSync(join(bin, 'docker'), FAUX_DOCKER)
  chmodSync(join(bin, 'docker'), 0o755)
})

// Dépôt jetable, faux docker et essais : tout est supprimé à la fin.
after(() => rmSync(racine, { recursive: true, force: true }))

function lancer({ digests = [AMD, ARM], extra = {}, pushed = ATTENDUE } = {}) {
  const dossier = mkdtempSync(join(racine, 'essai-'))
  const dd = join(dossier, 'digests')
  mkdirSync(dd)
  for (const d of digests) writeFileSync(join(dd, d), '')
  const sortie = join(dossier, 'output')
  writeFileSync(sortie, '')
  const env = {
    ...process.env,
    PATH: `${bin}:${process.env.PATH}`,
    GITHUB_ACTIONS: '',
    GITHUB_OUTPUT: sortie,
    GITHUB_SERVER_URL: 'https://github.com',
    GITHUB_REPOSITORY: 'o/image',
    IMAGE,
    VERSION,
    COMMIT: commit,
    DIGESTS_DIR: dd,
    EXPECTED_PLATFORMS: 'linux/amd64,linux/arm64',
    DOCKER_METADATA_OUTPUT_JSON: JSON.stringify({ tags: [`${IMAGE}:${VERSION}`, `${IMAGE}:latest`] }),
    FAKE_DIR: dossier,
    FAKE_INDEX: INDEX,
    FAKE_PUSHED_DIGEST: pushed,
    ...extra,
  }
  const r = spawnSync('bash', [join(ICI, 'assemble-index.sh')], { cwd: repo, encoding: 'utf8', env })
  const journal = existsSync(join(dossier, 'log')) ? readFileSync(join(dossier, 'log'), 'utf8').trim().split('\n') : []
  const res = { code: r.status, out: r.stdout + r.stderr, journal, output: readFileSync(sortie, 'utf8') }
  rmSync(dossier, { recursive: true, force: true })
  return res
}

const pousse = (journal) => journal.some((l) => l.startsWith('buildx imagetools create ') && !l.includes('--dry-run'))

test('index-annotations : date du committer, identique d\'une exécution à l\'autre', () => {
  const lancerCli = () =>
    execFileSync(process.execPath, [join(ICI, 'index-annotations.mjs'), '--version', VERSION, '--commit', commit, '--repo', repo], {
      encoding: 'utf8',
      env: { ...process.env, GITHUB_SERVER_URL: 'https://github.com', GITHUB_REPOSITORY: 'o/image' },
    })
  const a = lancerCli()
  assert.match(a, /^index:org\.opencontainers\.image\.created=2025-12-11T12:00:00\.000Z$/m)
  assert.match(a, new RegExp(`^index:org\\.opencontainers\\.image\\.revision=${commit}$`, 'm'))
  assert.equal(lancerCli(), a)
})

test('index-annotations : commit absent ou abrégé refusé', () => {
  for (const c of ['f'.repeat(40), commit.slice(0, 12)]) {
    const r = spawnSync(process.execPath, [join(ICI, 'index-annotations.mjs'), '--version', VERSION, '--commit', c, '--repo', repo], {
      encoding: 'utf8',
      env: { ...process.env, GITHUB_ACTIONS: '', GITHUB_SERVER_URL: 'https://github.com', GITHUB_REPOSITORY: 'o/image' },
    })
    assert.equal(r.status, 2, c)
  }
})

test('première publication : index calculé (dry-run), puis poussé, empreinte en sortie', () => {
  const r = lancer()
  assert.equal(r.code, 0, r.out)
  assert.equal(r.output, `digest=${ATTENDUE}\n`)
  const i = r.journal.findIndex((l) => l.includes('--dry-run'))
  const j = r.journal.findIndex((l) => l.startsWith('buildx imagetools create ') && !l.includes('--dry-run'))
  assert.ok(i >= 0 && j > i, r.journal.join('\n'))
  // Sources dans l'ordre des empreintes, annotations du commit, aucune « created » du jour.
  assert.ok(r.journal[j].endsWith(`${IMAGE}@sha256:${AMD} ${IMAGE}@sha256:${ARM}`), r.journal[j])
  assert.ok(r.journal[j].includes('--annotation index:org.opencontainers.image.created=2025-12-11T12:00:00.000Z'), r.journal[j])
  assert.equal(r.journal[i].replace(' --dry-run', ''), r.journal[j])
})

test('relance (étiquette déjà sur le même index) : mêmes arguments, même empreinte', () => {
  const a = lancer()
  const b = lancer({ extra: { FAKE_EXISTING: ATTENDUE } })
  assert.equal(b.code, 0, b.out)
  assert.match(b.out, /même contenu/)
  assert.equal(b.output, a.output)
  assert.deepEqual(b.journal, a.journal)
})

test('étiquette de version sur un autre contenu : refus, rien n\'est poussé', () => {
  const r = lancer({ extra: { FAKE_EXISTING: AUTRE } })
  assert.equal(r.code, 1, r.out)
  assert.match(r.out, /déjà publiée avec un autre contenu/)
  assert.equal(pousse(r.journal), false, r.journal.join('\n'))
  assert.equal(r.output, '')
})

test('registre illisible : rien n\'est poussé', () => {
  const r = lancer({ extra: { FAKE_INSPECT_ERROR: 'ERROR: unauthorized: authentication required' } })
  assert.notEqual(r.code, 0)
  assert.equal(pousse(r.journal), false)
})

test('autre « not found » que l\'étiquette demandée : rien n\'est poussé', () => {
  for (const erreur of ['ERROR: failed to authorize: token endpoint not found', `ERROR: ${IMAGE}:9.9.9: not found`]) {
    const r = lancer({ extra: { FAKE_INSPECT_ERROR: erreur } })
    assert.equal(r.code, 2, r.out)
    assert.match(r.out, /lecture de l'étiquette de version sur le registre impossible/)
    assert.equal(pousse(r.journal), false, erreur)
  }
})

test('index publié différent de celui calculé : échec', () => {
  const r = lancer({ pushed: AUTRE })
  assert.notEqual(r.code, 0)
  assert.match(r.out, /n'est pas celui calculé/)
  assert.equal(r.output, '')
})

test('nombre d\'images ou nom d\'empreinte inattendu : rien n\'est fait', () => {
  for (const digests of [[AMD], [AMD, ARM, 'c'.repeat(64)], [AMD, 'pas-une-empreinte']]) {
    const r = lancer({ digests })
    assert.notEqual(r.code, 0, digests.join(','))
    assert.deepEqual(r.journal, [], digests.join(','))
  }
})

test('étiquette de version absente des étiquettes calculées : rien n\'est fait', () => {
  const r = lancer({ extra: { DOCKER_METADATA_OUTPUT_JSON: JSON.stringify({ tags: [`${IMAGE}:latest`] }) } })
  assert.notEqual(r.code, 0)
  assert.deepEqual(r.journal, [])
})

// Le job « docker » de ci.yml exerce le refus contre un vrai registre : il
// doit vérifier la cause de l'échec (code 1 et message du garde-fou), pas
// seulement l'échec.
test('CI : le cas « contenu différent » vérifie le code et le message du refus', () => {
  const ci = readFileSync(join(ICI, '..', '..', '.github', 'workflows', 'ci.yml'), 'utf8')
  const etape = ci.slice(ci.indexOf('# 3. The version tag already points to another content'), ci.indexOf('Reproducible index: $d1'))
  assert.match(etape, /\[ "\$code" -eq 1 \]/)
  const m = etape.match(/grep -qF '([^']+)'/)
  assert.ok(m, 'message attendu absent du test de la CI')
  assert.ok(readFileSync(join(ICI, 'lib.mjs'), 'utf8').includes(m[1]), `« ${m[1]} » n'est pas le message de lib.mjs`)
  const r = lancer({ extra: { FAKE_EXISTING: AUTRE } })
  assert.equal(r.code, 1)
  assert.ok(r.out.includes(m[1]), r.out)
})
