// Logique partagée des garde-fous de publication (sans dépendance, sans
// effet de bord) : utilisée par verify-release.mjs, check-no-newer.mjs et
// check-environment.mjs, et testée par release.test.mjs.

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
