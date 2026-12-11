// Validations d'une valeur entière (empreinte, référence d'image, SHA…) dans
// les scripts de publication et les workflows. « grep -x » valide chaque ligne
// séparément : une valeur à plusieurs lignes passerait si une seule ligne
// correspond. Chaque validation doit donc refuser tout saut de ligne.
//   node --test tools/release/*.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ICI = fileURLToPath(new URL('.', import.meta.url))
const RACINE = join(ICI, '..', '..')
const SHA = 'a'.repeat(40)
const EMPREINTE = `sha256:${'b'.repeat(64)}`

function waitForCi(env) {
  // HOME et configuration de gh dans un dossier jetable : si le script
  // appelait gh malgré tout, rien ne serait écrit dans la copie de travail.
  const maison = mkdtempSync(join(tmpdir(), 'fwt-home-'))
  try {
    return spawnSync('sh', [join(ICI, 'wait-for-ci.sh')], {
      encoding: 'utf8',
      cwd: maison,
      env: { PATH: process.env.PATH, HOME: maison, XDG_STATE_HOME: maison, GH_CONFIG_DIR: maison, GITHUB_ACTIONS: '', GH_TOKEN: '', TIMEOUT: '0', INTERVAL: '0', ...env },
    })
  } finally {
    rmSync(maison, { recursive: true, force: true })
  }
}

test('wait-for-ci : REPO, SHA ou WORKFLOW sur plusieurs lignes refusés (code 2)', () => {
  for (const [nom, env] of [
    ['SHA', { REPO: 'o/r', SHA: `${SHA}\nzzz` }],
    ['SHA (saut final)', { REPO: 'o/r', SHA: `${SHA}\n` }],
    ['REPO', { REPO: 'o/r\n../../x', SHA }],
    ['WORKFLOW', { REPO: 'o/r', SHA, WORKFLOW: 'ci.yml\nx' }],
  ]) {
    const r = waitForCi(env)
    assert.equal(r.status, 2, `${nom} : ${r.stderr}`)
    assert.match(r.stderr, /invalide/, nom)
  }
})

test('assemble-index : nom de fichier d\'empreinte sur plusieurs lignes refusé', () => {
  const dossier = mkdtempSync(join(tmpdir(), 'fwt-valid-'))
  try {
    const dd = join(dossier, 'digests')
    mkdirSync(dd)
    writeFileSync(join(dd, `${'a'.repeat(64)}\n${'c'.repeat(64)}`), '')
    writeFileSync(join(dd, 'b'.repeat(64)), '')
    const r = spawnSync('bash', [join(ICI, 'assemble-index.sh')], {
      encoding: 'utf8',
      env: {
        PATH: process.env.PATH,
        GITHUB_ACTIONS: '',
        IMAGE: 'ghcr.io/o/image',
        VERSION: '1.2.3',
        COMMIT: SHA,
        DIGESTS_DIR: dd,
        EXPECTED_PLATFORMS: 'linux/amd64,linux/arm64',
        DOCKER_METADATA_OUTPUT_JSON: '{"tags":["ghcr.io/o/image:1.2.3"]}',
      },
    })
    assert.equal(r.status, 1, r.stderr)
    assert.match(r.stderr, /fichier d'empreinte inattendu/)
  } finally {
    rmSync(dossier, { recursive: true, force: true })
  }
})

// Bloc « run: | » d'une étape (désigné par une ligne qu'il contient), sans son
// indentation.
function blocRun(fichier, repere) {
  const lignes = readFileSync(join(RACINE, fichier), 'utf8').split('\n')
  const i = lignes.findIndex((l) => l.includes(repere))
  assert.ok(i >= 0, `${repere} introuvable dans ${fichier}`)
  let debut = i
  while (!/^\s*run: \|$/.test(lignes[debut])) debut--
  const retrait = lignes[debut + 1].match(/^\s*/)[0].length
  const bloc = []
  for (const l of lignes.slice(debut + 1)) {
    if (l.trim() !== '' && l.match(/^\s*/)[0].length < retrait) break
    bloc.push(l.slice(retrait))
  }
  return bloc.join('\n')
}

function executerBloc(script, env) {
  const dossier = mkdtempSync(join(tmpdir(), 'fwt-run-'))
  try {
    const sortie = join(dossier, 'output')
    writeFileSync(sortie, '')
    const r = spawnSync('bash', ['-e', '-c', script], {
      encoding: 'utf8',
      env: { PATH: process.env.PATH, GITHUB_OUTPUT: sortie, RUNNER_TEMP: dossier, ...env(dossier) },
    })
    return { code: r.status, out: r.stdout + r.stderr, output: readFileSync(sortie, 'utf8') }
  } finally {
    rmSync(dossier, { recursive: true, force: true })
  }
}

test('setup-builder : image épinglée en double (deux lignes FROM) refusée', () => {
  const script = blocRun('.github/actions/setup-builder/action.yml', 'lire buildkit')
  const ligne = (nom) => `FROM moby/buildkit:v1.0.0@sha256:${'d'.repeat(64)} AS ${nom}`
  const essayer = (lignes) =>
    executerBloc(script, (dossier) => {
      mkdirSync(join(dossier, '.github', 'buildkit'), { recursive: true })
      writeFileSync(join(dossier, '.github', 'buildkit', 'Dockerfile'), lignes.join('\n') + '\n')
      return { GITHUB_WORKSPACE: dossier }
    })
  const ok = essayer([ligne('buildkit'), ligne('frontend'), ligne('sbom-scanner')])
  assert.equal(ok.code, 0, ok.out)
  const double = essayer([ligne('buildkit'), ligne('buildkit'), ligne('frontend'), ligne('sbom-scanner')])
  assert.equal(double.code, 1, double.out)
  assert.match(double.out, /image « buildkit » absente, en double ou non épinglée/)
  assert.doesNotMatch(double.output, /^buildkit=/m)
})

for (const [fichier, repere, variable] of [
  ['.github/actions/build-image/action.yml', "empreinte d'image absente ou invalide", 'DIGEST'],
  ['.github/workflows/release.yml', 'invalid or missing index digest', 'DIGEST'],
]) {
  test(`${fichier} : empreinte sur plusieurs lignes refusée`, () => {
    const script = blocRun(fichier, repere)
    const ok = executerBloc(script, () => ({ [variable]: EMPREINTE, PLATFORM: 'linux/amd64', IMAGE: 'ghcr.io/o/image' }))
    assert.equal(ok.code, 0, ok.out)
    for (const valeur of [`${EMPREINTE}\nautre`, `autre\n${EMPREINTE}`, `${EMPREINTE}\n`]) {
      const r = executerBloc(script, () => ({ [variable]: valeur, PLATFORM: 'linux/amd64', IMAGE: 'ghcr.io/o/image' }))
      assert.equal(r.code, 1, `${JSON.stringify(valeur)} : ${r.out}`)
      assert.equal(r.output, '', JSON.stringify(valeur))
    }
  })
}

test('plus aucune validation ligne par ligne (« | grep -x ») d\'une valeur dans les workflows et scripts', () => {
  const fichiers = [
    ...readdirSync(join(RACINE, '.github', 'workflows')).map((f) => join('.github', 'workflows', f)),
    ...readdirSync(join(RACINE, '.github', 'actions')).map((d) => join('.github', 'actions', d, 'action.yml')),
    ...readdirSync(ICI).filter((f) => f.endsWith('.sh')).map((f) => join('tools', 'release', f)),
  ]
  const fautifs = []
  for (const f of fichiers) {
    const lignes = readFileSync(join(RACINE, f), 'utf8').split('\n')
    lignes.forEach((l, i) => {
      // Une valeur passée à grep par printf/echo et validée avec -x, sans
      // refus préalable des sauts de ligne (« case … *'<saut>'*) return 1 »
      // juste au-dessus, comme dans la fonction conforme de wait-for-ci.sh).
      const garde = lignes.slice(Math.max(0, i - 3), i).some((p) => /case \$\w+ in \*'$/.test(p))
      if (/\b(?:printf|echo)\b[^|]*\|\s*grep\s+-[A-Za-z]*x/.test(l) && !garde) fautifs.push(`${f}:${i + 1}`)
    })
  }
  assert.deepEqual(fautifs, [])
})
