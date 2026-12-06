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

### Before opening a pull request

```sh
npm run typecheck
npm test
npm run build
npm run check:forbidden
```

If you touched the public pages, also run the visual comparison (`cd tools/visual && npm install && npx playwright install chromium && npm run compare`, after `npm run build`). If you touched the admin panel, run `npm run admin-e2e` in the same folder.

### Conventions

- TypeScript strict, React 19 function components, Tailwind CSS. No new dependency without a good reason (say why in the pull request).
- The code and its comments are in French, as is the admin panel; public documentation is in English and French.
- Every admin API route checks the role on the server side and is listed in the authorization matrix (`server/admin.test.ts`).
- Never commit secrets, real Discord IDs or the addresses of a real deployment (`npm run check:forbidden` and gitleaks guard this).
- One topic per pull request, with a clear description of what changes and how you tested it.

By contributing, you agree that your contribution is released under the [license of the project](LICENSE) (MIT with the Commons Clause) and that you follow our [Code of Conduct](CODE_OF_CONDUCT.md).

## Français

Merci de votre intérêt ! Signalements de bugs, idées et pull requests sont bienvenus.

- **Bugs et idées** : ouvrez une [issue](https://github.com/CGS-Group/fivem-website-template/issues/new/choose) avec le modèle adapté, après avoir cherché parmi les issues existantes.
- **Failles de sécurité** : jamais dans une issue publique, voir [SECURITY.md](SECURITY.md).
- **Gros changements** : ouvrez d'abord une issue pour en discuter.
- Règle du projet : le site public garde le même rendu ; un changement de design a sa place dans votre fork.
- Avant une pull request : `npm run typecheck`, `npm test`, `npm run build`, `npm run check:forbidden` (et la comparaison visuelle ou le parcours de l'administration dans `tools/visual` si vous y avez touché).
- Le code, ses commentaires et l'administration sont en français ; la documentation publique est en anglais et en français.
- En contribuant, vous acceptez que votre contribution soit publiée sous [la licence du projet](LICENSE) (MIT avec la Commons Clause) et vous respectez notre [code de conduite](CODE_OF_CONDUCT.md).
