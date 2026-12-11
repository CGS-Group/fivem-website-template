# Contributing

[English](#english) · [Français](#français)

## English

Thanks for your interest! Bug reports, ideas and pull requests are welcome.

### Before you start

- **Bugs and ideas**: open an [issue](https://github.com/CGS-Group/fivem-website-template/issues/new/choose) with the matching template. Search existing issues first.
- **Security issues**: never in a public issue; see [SECURITY.md](SECURITY.md).
- **Large changes**: open an issue first to discuss them, so your work fits the project.

The guiding rule of the project: the public site must keep the same look. A change of design belongs in your own fork; changes here should improve configuration, the admin panel, performance, security or documentation.

### Set up

Requirements: Node.js 24 and npm.

```sh
git clone https://github.com/<you>/fivem-website-template.git
cd fivem-website-template
npm install
npm run dev     # http://localhost:3000
```

Optional but recommended: block commits that contain a secret, before they reach your public fork. Install [gitleaks](https://github.com/gitleaks/gitleaks) (8.19 or later), then run once `git config core.hooksPath tools/hooks`.

### Before opening a pull request

```sh
npm run typecheck
npm test
npm run build
```

If you touched the admin panel, also run the end-to-end run (after `npm run build`): `cd tools/e2e && npm install && npx playwright install chromium && npm run admin-e2e`.

### Conventions

- TypeScript strict, React 19 function components, Tailwind CSS. No new dependency without a good reason (say why in the pull request).
- The code and its comments are in French, as is the admin panel; public documentation is in English and French.
- Every admin API route checks the role on the server side and is listed in the authorization matrix (`server/admin.test.ts`).
- Never commit secrets, real Discord IDs or the addresses of a real deployment (gitleaks guards against secrets).
- One topic per pull request, with a clear description of what changes and how you tested it.

### Dependency overrides

`package.json` has two `overrides` (JSON allows no comment there, hence this note):

- **`effect` pinned to an exact version**: `prisma` depends on `@prisma/config`, which declares an exact `effect` version affected by a known vulnerability (GHSA-7589-6fvf-x4pw, ReDoS, fixed in 3.22.1). The override forces a fixed version. Dependabot does not bump an exact override: at each Prisma update, check what `@prisma/config` declares (`npm view @prisma/config@<version> dependencies.effect`); remove the override once it declares 3.22.1 or later (`npm ls effect`, then `npm audit` must stay clean), otherwise move it to the latest 3.x if needed.
- **`better-sqlite3` under `@prisma/adapter-better-sqlite3`**: the adapter declares `better-sqlite3` 12, the project uses 13 (prebuilt binaries for Node 24, no compilation in the image). The override makes the adapter use the project's version (`$better-sqlite3`); the tests and the CI run on it. Remove it once the adapter declares 13.

### Releasing (maintainers)

The Docker image (`ghcr.io/cgs-group/fivem-website-template`) is published by `.github/workflows/release.yml`, only from a version tag on `main`:

1. In a pull request: bump `version` in `package.json` (and `package-lock.json`: `npm version --no-git-tag-version 1.2.3`), move the `[Unreleased]` entries of `CHANGELOG.md` under the new version with today's date.
2. Merge it, then wait for the CI (`ci`) to be **green on that merge commit of `main`**. Only a CI run started by the push on `main` counts: tag the commit `main` points to right after the merge. If two merges follow each other quickly, the CI run of the first commit is cancelled by the second one: that first commit can no longer be released, tag the commit `main` points to. This is on purpose: the tag does not have to be on the current head of `main`. Any commit of `main` whose own CI run (started by its push) is green is accepted, even if `main` has moved on since.
3. Tag that commit and push the tag: `git tag -a v1.2.3 -m v1.2.3 <commit> && git push origin v1.2.3`.
4. The `release` workflow checks the tag (semver, commit on `main`, same version as `package.json`, CI green on that commit, no newer stable version already tagged, `release` environment present and requiring an approval), builds each architecture on its own native runner and pushes them by digest, without any tag. Anything wrong stops it before the build, with the reason in the log.
5. Approve the `release` environment (Actions › the run › *Review deployments*). Just before setting the tags, the workflow checks the repository's tags again (another version may have been released while the approval waited). Only then are the tags set (`1.2.3`, `1.2`, `1`, `latest`). A pre-release (`v1.2.0-rc.1`) only gets its own tag, never `latest`. A last job (`attester`) then signs the build provenance of the published image, with up to three attempts a few minutes apart.
6. Create the GitHub release from the tag, with the CHANGELOG section.

**If the signature fails** (job `attester` red, for example `error creating tlog entry` during an outage of the Sigstore transparency log): the image and its tags are already published, only the provenance is missing. Wait for the outage to end ([Sigstore status](https://status.sigstore.dev/)), then use *Re-run failed jobs* on the run: only `attester` runs again, with no new approval, and the tags are not set again. The multi-architecture index is reproducible (its annotations, including `created`, come from the tagged commit only): if `publier` itself is run again, setting the tags again for the same version gives the same digest and changes nothing; if the version tag already points to another content (for example after *Re-run all jobs*, which rebuilds the images), `publier` refuses and sets nothing. Never use *Re-run all jobs* on a release whose tags were set.

**1.1.0** was published before this split: its signature failed (transparency log outage) and the old workflow signed in the same job as the tags. Unless it was signed since, `1.1.0` has no build provenance attestation (`gh attestation verify` fails for it); the next versions are signed by `attester`.

A version older than the latest stable one is refused (`latest`, `1.x` and `1` never go back): there is no fix released on an older line (for example `v1.0.5` after `v1.1.0`) without first adapting `tools/release/lib.mjs` and the tags of `release.yml`. A tag that is not a valid version (`vtest`) publishes nothing: delete it (`git push origin :refs/tags/vtest`). If the approval is rejected, nothing is tagged; the untagged images pushed by digest can be deleted from the package page.

Expected repository settings (owner):

- **Environment `release`**: Settings › Environments › New environment `release` › *Required reviewers* (at least one maintainer; *Prevent self-review* if there are two or more) and *Deployment branches and tags* › *Selected branches and tags* › tag rule `v*`.
- **Tag ruleset**: Settings › Rules › Rulesets › New tag ruleset, target `v*` (include pattern `refs/tags/v*`), rules *Restrict updates* and *Restrict deletions*, empty bypass list: a version tag can then never be moved or deleted, even by an administrator. Creation stays open to maintainers; it is guarded by the approval of the `release` environment (with *Restrict creations*, the bypass list would have to hold the maintainers, who could then also move or delete tags).
- **Branch ruleset on `main`**: pull request required, required status checks = the jobs of `ci` (typecheck, tests, build, gitleaks, npm-audit, docker on both runners), no force push, no deletion.
- **Organization**: Organization settings › Authentication security › *Require two-factor authentication*.

The workflow guards against mistakes; they do not stop someone who can push a tag and change the workflow: the tag ruleset and the protection of `main` are what limit that.

By contributing, you agree that your contribution is released under the [license of the project](LICENSE) (MIT with the Commons Clause) and that you follow our [Code of Conduct](CODE_OF_CONDUCT.md).

## Français

Merci de votre intérêt ! Signalements de bugs, idées et pull requests sont bienvenus.

- **Bugs et idées** : ouvrez une [issue](https://github.com/CGS-Group/fivem-website-template/issues/new/choose) avec le modèle adapté, après avoir cherché parmi les issues existantes.
- **Failles de sécurité** : jamais dans une issue publique, voir [SECURITY.md](SECURITY.md).
- **Gros changements** : ouvrez d'abord une issue pour en discuter.
- Facultatif mais conseillé : bloquer tout commit qui contient un secret, avant qu'il n'atteigne votre fork public. Installez [gitleaks](https://github.com/gitleaks/gitleaks) (8.19 ou plus), puis lancez une fois `git config core.hooksPath tools/hooks`.
- Règle du projet : le site public garde le même rendu ; un changement de design a sa place dans votre fork.
- Avant une pull request : `npm run typecheck`, `npm test`, `npm run build` (et le parcours de bout en bout de l'administration dans `tools/e2e` si vous y avez touché : `npm install && npx playwright install chromium && npm run admin-e2e`).
- Le code, ses commentaires et l'administration sont en français ; la documentation publique est en anglais et en français.
- **`overrides` de `package.json`** (le JSON n'accepte pas de commentaire) : `effect` est épinglé parce que `@prisma/config` déclare une version exacte touchée par GHSA-7589-6fvf-x4pw (corrigée en 3.22.1) ; Dependabot ne monte pas cet épinglage : à chaque mise à jour de Prisma, vérifiez ce que déclare `@prisma/config` et retirez l'override dès qu'il demande 3.22.1 ou plus (`npm ls effect`, `npm audit` propre). `better-sqlite3` 13 est imposé sous `@prisma/adapter-better-sqlite3`, qui déclare la 12 : à retirer quand l'adaptateur déclarera la 13. Détails dans la section anglaise *Dependency overrides*.
- **Publier une version (mainteneurs)** : l'image Docker n'est publiée que par une étiquette de version sur `main`. Dans une pull request, montez la version (`npm version --no-git-tag-version 1.2.3`) et déplacez la section `[Unreleased]` du `CHANGELOG.md` sous la nouvelle version ; fusionnez ; attendez la CI verte **sur le commit de fusion de `main`** ; étiquetez ce commit (`git tag -a v1.2.3 -m v1.2.3 <commit> && git push origin v1.2.3`) ; le workflow `release` vérifie l'étiquette (semver, commit sur `main`, même version que `package.json`, CI verte sur ce commit, environnement `release` présent et soumis à approbation), construit chaque architecture sur son runner natif, puis attend l'approbation de l'environnement `release` (Actions › l'exécution › *Review deployments*) avant de poser les étiquettes ; un dernier job, `attester`, signe ensuite la provenance (trois essais espacés de quelques minutes). **Si la signature échoue** (panne du journal de transparence Sigstore, par exemple `error creating tlog entry`) : l'image et ses étiquettes sont déjà publiées ; une fois la panne finie, utilisez *Re-run failed jobs* : seul `attester` repart, sans nouvelle approbation ni nouvelle pose d'étiquettes. L'index multi-architecture est reproductible (annotations tirées du seul commit étiqueté) : relancer `publier` pour la même version redonne la même empreinte et ne change rien ; si l'étiquette de version désigne déjà un autre contenu (après *Re-run all jobs*, qui reconstruit les images), `publier` refuse. N'utilisez jamais *Re-run all jobs* sur une publication dont les étiquettes sont posées. La `1.1.0`, publiée avec l'ancien workflow pendant une panne de Sigstore, n'a pas d'attestation de provenance si elle n'a pas été signée depuis. Une préversion (`v1.2.0-rc.1`) n'obtient jamais `latest`. Une version plus ancienne que la dernière stable est refusée, y compris si elle sort pendant l'attente d'approbation : pas de correctif sur une ancienne ligne sans adapter `tools/release/lib.mjs`. Si deux fusions se suivent, la CI du premier commit est annulée : étiquetez le commit où pointe `main`. C'est voulu : l'étiquette n'a pas à être sur la tête actuelle de `main` ; tout commit de `main` dont la propre CI (lancée par son push) est verte est accepté, même si `main` a avancé depuis. Une étiquette qui n'est pas une version (`vtest`) ne publie rien : supprimez-la. Réglages attendus du dépôt : voir la section anglaise *Releasing* ci-dessus.
- En contribuant, vous acceptez que votre contribution soit publiée sous [la licence du projet](LICENSE) (MIT avec la Commons Clause) et vous respectez notre [code de conduite](CODE_OF_CONDUCT.md).
