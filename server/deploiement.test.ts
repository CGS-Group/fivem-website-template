// Fichiers de déploiement : les trois fichiers compose (dépôt et install.sh)
// gardent le durcissement prouvé par la CI (job docker de ci.yml, DEP-10) et
// la même image Caddy épinglée (DEP-9). Dependabot ne voit pas le compose
// écrit par install.sh : ce test échoue si les copies divergent.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const racine = path.resolve(import.meta.dirname, '..')
const lire = (f: string) => fs.readFileSync(path.join(racine, f), 'utf8')

/** Compose écrit par install.sh (document entre <<'YAML' et YAML). */
function composeInstall(): string {
  const m = lire('install.sh').match(/<<'YAML'\n([\s\S]*?)\nYAML\n/)
  if (!m) throw new Error('compose introuvable dans install.sh')
  return m[1]!
}

const FICHIERS = {
  'docker-compose.yml': () => lire('docker-compose.yml'),
  'docker-compose.caddy.yml': () => lire('docker-compose.caddy.yml'),
  'install.sh': composeInstall,
}

/** Bloc d'un service (de « <nom>: » au service suivant). */
function service(compose: string, nom: string): string {
  const m = compose.match(new RegExp(`\\n  ${nom}:\\n([\\s\\S]*?)(?=\\n  [a-z][\\w-]*:\\n|\\n[a-z][\\w-]*:|$)`))
  if (!m) throw new Error(`service ${nom} introuvable`)
  return m[1]!
}

/** Éléments d'une liste YAML (« clé: » suivie de « - valeur »), commentaires ignorés. */
function liste(bloc: string, cle: string): string[] {
  const lignes = bloc.split('\n')
  const i = lignes.findIndex((l) => l.trim() === `${cle}:`)
  if (i < 0) return []
  const valeurs: string[] = []
  for (const l of lignes.slice(i + 1)) {
    const t = l.trim()
    if (t.startsWith('#')) continue
    if (!t.startsWith('- ')) break
    valeurs.push(t.slice(2).trim())
  }
  return valeurs
}

/** Options équivalentes de docker run (celles qu'exerce la CI). */
function optionsDocker(bloc: string): string[] {
  const opts = [
    ...liste(bloc, 'security_opt').map((v) => `--security-opt ${v}`),
    ...(/\n\s*read_only: true\n/.test(`\n${bloc}\n`) ? ['--read-only'] : []),
    ...liste(bloc, 'tmpfs').map((v) => `--tmpfs ${v}`),
    ...liste(bloc, 'cap_drop').map((v) => `--cap-drop ${v}`),
    ...liste(bloc, 'cap_add').map((v) => `--cap-add ${v}`),
  ]
  return opts
}

/** Options du test fumée durci de la CI (variable HARDENING de ci.yml). */
function optionsCi(): string[] {
  const m = lire('.github/workflows/ci.yml').match(/\n\s+HARDENING: (.+)\n/)
  if (!m) throw new Error('HARDENING introuvable dans ci.yml')
  return m[1]!.trim().split(/\s+(?=--)/)
}

describe('DEP-10 — durcissement des fichiers compose', () => {
  it('la CI exerce no-new-privileges, cap-drop ALL et seulement quelques capacités', () => {
    const ci = optionsCi()
    expect(ci).toContain('--security-opt no-new-privileges:true')
    expect(ci).toContain('--cap-drop ALL')
    expect(ci.filter((o) => o.startsWith('--cap-add')).length).toBeLessThanOrEqual(5)
  })

  it.each(Object.keys(FICHIERS))('%s : service du site durci exactement comme la CI l’a prouvé', (nom) => {
    const site = service(FICHIERS[nom as keyof typeof FICHIERS](), 'site')
    expect(optionsDocker(site)).toEqual(optionsCi())
  })

  // /tmp en mémoire : sans taille, il pourrait grossir jusqu'à la moitié de la
  // RAM de l'hôte. Le serveur n'y écrit rien lui-même (envois traités en
  // mémoire par sharp) : 64 Mo suffisent.
  it.each(Object.keys(FICHIERS))('%s : /tmp en tmpfs de taille bornée (64 Mo)', (nom) => {
    const site = service(FICHIERS[nom as keyof typeof FICHIERS](), 'site')
    expect(liste(site, 'tmpfs')).toEqual(['/tmp:size=64m'])
  })

  it('la CI exerce /tmp borné, y compris dans le test de démarrage minimal', () => {
    expect(optionsCi()).toContain('--tmpfs /tmp:size=64m')
    const ci = lire('.github/workflows/ci.yml')
    expect(ci.match(/--tmpfs \S+/g)?.every((o) => o === '--tmpfs /tmp:size=64m')).toBe(true)
  })
})

describe('DEP-9 — image Caddy épinglée', () => {
  const caddy = (compose: string) => `\n${service(compose, 'caddy')}`.match(/\n\s*image: (\S+)/)?.[1]

  it('épinglée par version et empreinte, identique dans docker-compose.caddy.yml et install.sh', () => {
    const depot = caddy(FICHIERS['docker-compose.caddy.yml']())
    expect(depot).toMatch(/^caddy:\d+\.\d+\.\d+@sha256:[0-9a-f]{64}$/)
    expect(caddy(composeInstall())).toBe(depot)
  })
})
