// Logique partagée des garde-fous de publication (sans dépendance, sans
// effet de bord) : utilisée par verify-release.mjs, check-no-newer.mjs,
// check-environment.mjs, index-annotations.mjs et check-existing-index.mjs,
// et testée par lib.test.mjs.

export const SEMVER =
  /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?$/

export class Refus extends Error {}
export class Erreur extends Error {}

// Les messages peuvent contenir l'étiquette (choisie par qui la pousse) :
// échappée pour ne jamais former une commande de journal GitHub Actions.
export function echapper(texte) {
  return String(texte).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')
}

export function analyser(tag) {
  const m = SEMVER.exec(tag)
  if (!m) return null
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]), prerelease: m[4] !== undefined }
}

export function comparer(a, b) {
  return a.major - b.major || a.minor - b.minor || a.patch - b.patch
}

// Refuse si une version stable plus récente que « tag » figure parmi
// « etiquettes » (noms d'étiquettes, « v1.2.3 ») : « latest », « 1.x » et
// « 1 » reculeraient. Une préversion ne déplace aucune de ces étiquettes.
export function refuserSiPlusRecente(tag, etiquettes) {
  const semver = analyser(tag)
  if (!semver) throw new Refus(`l'étiquette « ${tag} » n'est pas une version semver valide`)
  if (semver.prerelease) return
  const plusRecentes = etiquettes
    .filter((t) => t && t !== tag)
    .map((t) => ({ t, v: analyser(t) }))
    .filter(({ v }) => v && !v.prerelease && comparer(v, semver) > 0)
    .sort((a, b) => comparer(b.v, a.v))
  if (plusRecentes.length > 0) {
    throw new Refus(`la version ${plusRecentes[0].t} est déjà publiée et plus récente que ${tag} : « latest » reculerait.`)
  }
}

// Sortie de « git ls-remote --tags » -> noms d'étiquettes (sans « ^{} »).
export function etiquettesLsRemote(sortie) {
  const noms = new Set()
  for (const ligne of sortie.split('\n')) {
    const m = /^[0-9a-f]{40,64}\trefs\/tags\/(.+?)(\^\{\})?$/.exec(ligne.trim())
    if (m) noms.add(m[1])
  }
  return [...noms]
}

// Réponse de GET /repos/{owner}/{repo}/environments/release -> refus si
// l'environnement n'existe pas ou n'exige pas d'approbateur. Tout autre
// statut (erreur d'API, droits) est un refus : dans le doute, on ne publie pas.
export function evaluerEnvironnement(statut, corps) {
  const aide = 'voir CONTRIBUTING.md, section « Releasing »'
  if (statut === 404) {
    throw new Refus(`l'environnement « release » n'existe pas : GitHub le créerait sans approbation. Créez-le avec un approbateur obligatoire (${aide}).`)
  }
  if (statut !== 200) throw new Refus(`lecture de l'environnement « release » impossible (HTTP ${statut}) : rien n'est publié.`)
  let donnees
  try {
    donnees = typeof corps === 'string' ? JSON.parse(corps) : corps
  } catch {
    throw new Refus('réponse illisible pour l\'environnement « release » : rien n\'est publié.')
  }
  const regles = Array.isArray(donnees?.protection_rules) ? donnees.protection_rules : []
  const approbation = regles.find((r) => r?.type === 'required_reviewers')
  if (!approbation || !Array.isArray(approbation.reviewers) || approbation.reviewers.length === 0) {
    throw new Refus(`l'environnement « release » n'exige aucun approbateur : ajoutez « Required reviewers » (${aide}).`)
  }
  return { approbateurs: approbation.reviewers.length }
}

// ─── Index multi-architecture reproductible ─────────────────────────────────
// Reposer les étiquettes d'une même version doit redonner EXACTEMENT le même
// index (même empreinte) : sinon une relance du job « publier » déplace les
// étiquettes vers un nouvel index, et une signature déjà faite ne couvre plus
// l'image publiée. docker/metadata-action met dans « created » l'heure du job
// et lit la description et la licence du dépôt en direct (modifiables entre
// deux exécutions) : les annotations de l'index sont donc construites ici,
// uniquement à partir du commit étiqueté et de constantes.

// Description de l'image (celle du dépôt GitHub à la v1.1.0, figée ici).
export const DESCRIPTION_IMAGE =
  'Ready-to-use website for your FiveM server: server-rendered public site, built-in admin panel, Discord login, one Docker container with zero required config.'
// Licence : MIT avec la Commons Clause, sans identifiant SPDX (valeur publiée
// jusqu'ici, détectée par GitHub).
export const LICENCE_IMAGE = 'NOASSERTION'

const EMPREINTE = /^sha256:[0-9a-f]{64}$/

// Annotations de l'index (niveau « index: » de buildx), triées par clé.
// « created » = date de commit (committer) du commit étiqueté, en UTC : elle
// ne dépend ni de l'heure du job ni du nombre de relances.
export function annotationsIndex({ version, revision, dateCommit, serveur, depot }) {
  if (!analyser(`v${version}`)) throw new Erreur(`version invalide : ${version}`)
  if (!/^[0-9a-f]{40}$/.test(String(revision))) throw new Erreur(`commit invalide : ${revision}`)
  if (!Number.isSafeInteger(dateCommit) || dateCommit < 0) throw new Erreur(`date de commit invalide : ${dateCommit}`)
  if (!/^https:\/\/[A-Za-z0-9.-]+(:\d+)?$/.test(String(serveur))) throw new Erreur(`adresse du serveur GitHub invalide : ${serveur}`)
  const m = /^[A-Za-z0-9_.-]+\/([A-Za-z0-9_.-]+)$/.exec(String(depot))
  if (!m) throw new Erreur(`dépôt invalide : ${depot}`)
  const url = `${serveur}/${depot}`
  const valeurs = {
    'org.opencontainers.image.created': new Date(dateCommit * 1000).toISOString(),
    'org.opencontainers.image.description': DESCRIPTION_IMAGE,
    'org.opencontainers.image.licenses': LICENCE_IMAGE,
    'org.opencontainers.image.revision': revision,
    'org.opencontainers.image.source': url,
    'org.opencontainers.image.title': m[1],
    'org.opencontainers.image.url': url,
    'org.opencontainers.image.version': version,
  }
  return Object.keys(valeurs)
    .sort()
    .map((cle) => `index:${cle}=${valeurs[cle]}`)
}

// Résultat de « docker buildx imagetools inspect <ref> --format
// '{{json .Manifest}}' » -> empreinte de l'index déjà publié, ou null si
// l'étiquette n'existe pas encore. « Absente » seulement si la dernière ligne
// d'erreur est exactement celle d'un manifeste manquant pour la référence
// demandée (« <ref>: not found » du résolveur containerd, ou « <ref>: manifest
// unknown »). Toute autre erreur (réseau, droits, 404 d'une autre ressource)
// arrête la publication : dans le doute, on ne pose rien.
export function lireInspection({ ref, statut, sortie, erreur }) {
  if (statut === 0) {
    let digest
    try {
      digest = JSON.parse(sortie)?.digest
    } catch {
      throw new Erreur('réponse illisible du registre pour l\'étiquette de version : rien n\'est publié.')
    }
    if (!EMPREINTE.test(String(digest))) throw new Erreur('empreinte invalide pour l\'étiquette de version existante : rien n\'est publié.')
    return digest
  }
  if (typeof ref !== 'string' || ref === '') throw new Erreur('référence de l\'étiquette de version absente')
  const lignes = String(erreur ?? '').split('\n').map((l) => l.trim()).filter(Boolean)
  const echappee = ref.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const absente = new RegExp(`^(?:ERROR: )?${echappee}: (?:not found|(?:MANIFEST_UNKNOWN: )?manifest unknown)$`, 'i')
  if (lignes.length > 0 && absente.test(lignes.at(-1)) && !lignes.slice(0, -1).some((l) => /^ERROR\b/i.test(l))) return null
  throw new Erreur(`lecture de l'étiquette de version sur le registre impossible (code ${statut}) : rien n'est publié.`)
}

// Garde-fou avant de poser les étiquettes : une version déjà publiée ne
// change jamais de contenu. Même empreinte -> la reposer ne change rien
// (relance du job « publier ») ; empreinte différente -> refus (par exemple
// « Re-run all jobs » : les images sont reconstruites, leurs empreintes
// changent, et l'étiquette de version serait déplacée).
export function deciderPublication(attendue, existante) {
  if (!EMPREINTE.test(String(attendue))) throw new Erreur(`empreinte attendue invalide : ${attendue}`)
  if (existante === null) return 'nouvelle'
  if (existante === attendue) return 'identique'
  throw new Refus(
    `cette version est déjà publiée avec un autre contenu (${existante}, l'index assemblé ici serait ${attendue}) : une version publiée ne change jamais. Si seule la signature a échoué, relancez uniquement les jobs en échec (« Re-run failed jobs ») ; sinon publiez une nouvelle version.`,
  )
}

// Lance une vérification en ligne de commande : code 1 et message ::error::
// (échappé) pour un refus, code 2 pour une erreur d'usage ou d'outil.
export async function executer(verification) {
  const actions = process.env.GITHUB_ACTIONS === 'true'
  try {
    const message = await verification()
    if (message) console.log(message)
  } catch (e) {
    const code = e instanceof Refus ? 1 : 2
    const texte = e instanceof Refus || e instanceof Erreur ? e.message : String(e)
    console.error(actions ? `::error::${echapper(texte)}` : `Refusé : ${texte}`)
    process.exit(code)
  }
}
