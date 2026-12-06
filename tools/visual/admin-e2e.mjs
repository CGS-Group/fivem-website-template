// Parcours de bout en bout de l'administration (Playwright, build de
// production, base temporaire) : connexion simulée OWNER (NODE_ENV=test
// seulement), modification et publication du titre du bandeau d'accueil,
// vérification sur le site public, envoi d'une image, restauration d'une
// version. Captures des écrans (bureau et mobile) dans admin-captures/,
// non comparées : elles servent à la relecture.
//
//   npm run build && cd tools/visual && npm run admin-e2e
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { REPO_ROOT, TOOL_DIR, startAppServer } from './lib.mjs'

const SORTIE = path.join(TOOL_DIR, 'admin-captures')
const IMAGE = path.join(REPO_ROOT, 'src', 'assets', 'logosf.png')
const TITRE_1 = 'TITRE MODIFIÉ'
const TITRE_2 = 'DEUXIÈME VERSION'

const etape = (m) => console.log(`  ✓ ${m}`)

async function contexte(browser, base, mobile) {
  const ctx = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: mobile,
    hasTouch: mobile,
    deviceScaleFactor: mobile ? 2 : 1,
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
    colorScheme: 'dark',
    reducedMotion: 'reduce',
  })
  await ctx.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.host === base.host || url.protocol === 'data:' || url.protocol === 'blob:') return route.continue()
    return route.abort('blockedbyclient')
  })
  return ctx
}

async function capture(page, nom, { pleine = false } = {}) {
  await page.waitForTimeout(250)
  await page.screenshot({ path: path.join(SORTIE, `${nom}.jpg`), type: 'jpeg', quality: 80, fullPage: pleine, animations: 'disabled', caret: 'hide' })
  console.log(`    capture ${nom}.jpg`)
}

/** Attend que l'aperçu (iframe) ait rendu la section. */
const apercuPret = (page) => page.frameLocator('iframe[title^="Aperçu"]').locator('section, nav, footer').first().waitFor({ timeout: 15000 })

async function publier(page) {
  await page.getByRole('button', { name: 'Publier', exact: true }).first().click()
  const dialogue = page.getByRole('dialog')
  await dialogue.getByRole('button', { name: 'Publier', exact: true }).click()
  await page.getByText('Publié : le site affiche la nouvelle version.').waitFor()
}

async function titrePublic(page, base) {
  const res = await page.request.get(new URL('/', base).toString())
  return res.text()
}

const { url, close } = await startAppServer({ env: { NODE_ENV: 'test' } })
const base = new URL(url)
fs.rmSync(SORTIE, { recursive: true, force: true })
fs.mkdirSync(SORTIE, { recursive: true })
const browser = await chromium.launch({ args: ['--force-color-profile=srgb', '--hide-scrollbars'] })
let erreurs = []

try {
  // ─── Bureau ────────────────────────────────────────────────────────────────
  const ctx = await contexte(browser, base, false)
  const page = await ctx.newPage()
  page.on('pageerror', (e) => erreurs.push(`${page.url()} : ${e.message}`))
  page.on('console', (m) => m.type() === 'error' && !/blockedbyclient|ERR_BLOCKED/.test(m.text()) && erreurs.push(`${page.url()} : ${m.text()}`))

  await page.goto(`${url}/api/test/connexion?role=OWNER&retour=/admin`)
  await page.getByRole('heading', { name: 'Bonjour Test OWNER' }).waitFor()
  etape('connexion simulée OWNER')
  await capture(page, 'bureau--tableau-de-bord')

  // Modifier le titre du bandeau, vérifier l'aperçu, publier.
  await page.goto(`${url}/admin/contenu/hero`)
  const champTitre = page.getByLabel('Titre', { exact: true })
  await champTitre.fill(TITRE_1)
  await page.frameLocator('iframe[title^="Aperçu"]').getByText(TITRE_1).first().waitFor({ timeout: 15000 })
  etape("titre modifié, visible dans l'aperçu")
  await capture(page, 'bureau--editeur-bandeau')
  assert.ok(!(await titrePublic(page, base)).includes(TITRE_1), 'le site ne doit pas changer avant la publication')
  await publier(page)
  assert.ok((await titrePublic(page, base)).includes(TITRE_1), 'le site public doit afficher le nouveau titre')
  etape('publication : le site public affiche le nouveau titre')

  // Deuxième version puis restauration de la première.
  await champTitre.fill(TITRE_2)
  await publier(page)
  assert.ok((await titrePublic(page, base)).includes(TITRE_2))
  await page.getByRole('button', { name: 'Versions' }).click()
  const versions = page.getByRole('dialog')
  await versions.getByRole('button', { name: 'Restaurer' }).first().click()
  await capture(page, 'bureau--versions')
  await versions.getByRole('button', { name: 'Confirmer la restauration' }).click()
  await page.getByText('Version restaurée et publiée.').waitFor()
  const apresRestauration = await titrePublic(page, base)
  assert.ok(apresRestauration.includes(TITRE_1) && !apresRestauration.includes(TITRE_2), 'la version restaurée doit être en ligne')
  await assert.doesNotReject(champTitre.and(page.locator(`[value="${TITRE_1}"]`)).waitFor({ timeout: 5000 }))
  etape('restauration : la première version est de nouveau en ligne')

  // Envoi d'une image.
  await page.goto(`${url}/admin/medias`)
  await page.getByText('Aucun média').waitFor()
  await page.locator('input[type=file]').setInputFiles(IMAGE)
  await page.getByText('Image envoyée.').waitFor()
  await page.getByText('logosf.png').first().waitFor()
  const img = page.locator('ul img').first()
  await img.waitFor()
  const src = await img.getAttribute('src')
  assert.match(src, /^\/uploads\/[a-f0-9]{32}-640\.webp$/)
  const fichier = await page.request.get(new URL(src, base).toString())
  assert.equal(fichier.status(), 200)
  assert.equal(fichier.headers()['content-type'], 'image/webp')
  assert.equal(fichier.headers()['x-content-type-options'], 'nosniff')
  etape('image envoyée, convertie en WebP et servie')
  await capture(page, 'bureau--medias')

  // Choisir l'image envoyée comme fond du bandeau (sélecteur d'image).
  await page.goto(`${url}/admin/contenu/hero`)
  await page.getByRole('button', { name: 'Image de fond' }).click()
  await page.getByRole('dialog').getByRole('tab', { name: 'Médias envoyés' }).click()
  await page.getByRole('dialog').getByText('logosf.png').waitFor()
  await capture(page, 'bureau--choix-image')
  await page.getByRole('dialog').getByText('logosf.png').click()
  assert.match(await page.getByText(/^\/uploads\/[a-f0-9]{32}\.webp$/).textContent(), /^\/uploads\//)
  etape("sélecteur d'image : média choisi")
  await page.getByRole('button', { name: 'Annuler les modifications' }).click()

  // Autres écrans.
  await page.goto(`${url}/admin/reglages`)
  await page.getByRole('heading', { name: 'Réglages du site' }).waitFor()
  await apercuPret(page)
  await capture(page, 'bureau--reglages')

  // Adresse du site (carte sous les réglages) : enregistrée telle quelle.
  const carteAdresse = page.getByRole('heading', { name: 'Adresse du site' })
  await carteAdresse.scrollIntoViewIfNeeded()
  await page.getByLabel('Adresse publique').fill(url)
  await page.getByRole('button', { name: "Enregistrer l'adresse" }).click()
  await page.getByText('Adresse du site enregistrée.').waitFor()
  etape('adresse du site enregistrée')
  await capture(page, 'bureau--adresse-site')

  await page.goto(`${url}/admin/contenu/features`)
  await page.getByRole('button', { name: /^1/ }).first().click()
  await apercuPret(page)
  await capture(page, 'bureau--editeur-liste')

  await page.goto(`${url}/admin/contenu/cgu`)
  await page.locator('.ProseMirror').first().waitFor()
  await apercuPret(page)
  await capture(page, 'bureau--page-legale')

  // Règlement : catégorie et page créées par l'interface.
  await page.goto(`${url}/admin/reglement`)
  await page.getByRole('button', { name: 'Nouvelle catégorie' }).click()
  await page.getByRole('dialog').getByLabel('Titre').fill('Règles générales')
  await page.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click()
  await page.getByRole('button', { name: 'Ajouter une page à Règles générales' }).click()
  await page.getByRole('dialog').getByLabel('Titre').fill('Respect et fair-play')
  await page.getByRole('dialog').getByRole('button', { name: 'Créer' }).click()
  await page.locator('.ProseMirror').waitFor()
  await page.locator('.ProseMirror').click()
  await page.keyboard.type('Le respect entre joueurs est obligatoire.')
  await page.getByRole('switch', { name: 'Publiée' }).click()
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click()
  await page.getByText('Page enregistrée : le site est à jour.').waitFor()
  const reglement = await page.request.get(new URL('/api/public/regulations/regles-generales/respect-et-fair-play', base).toString())
  assert.equal(reglement.status(), 200)
  etape('règlement : catégorie et page créées, page publiée')
  await capture(page, 'bureau--reglement')

  await page.goto(`${url}/admin/utilisateurs`)
  await page.getByRole('table').waitFor()
  await capture(page, 'bureau--utilisateurs')

  await page.goto(`${url}/admin/journal`)
  await page.getByRole('table').waitFor()
  await capture(page, 'bureau--journal')
  await ctx.close()

  // ─── Mobile ────────────────────────────────────────────────────────────────
  const ctxm = await contexte(browser, base, true)
  const m = await ctxm.newPage()
  m.on('pageerror', (e) => erreurs.push(`${m.url()} : ${e.message}`))
  await m.goto(`${url}/api/test/connexion?role=OWNER&retour=/admin`)
  await m.getByRole('heading', { name: 'Bonjour Test OWNER' }).waitFor()
  await capture(m, 'mobile--tableau-de-bord')
  await m.getByRole('button', { name: 'Ouvrir le menu' }).click()
  await capture(m, 'mobile--menu')
  await m.locator('#menu-admin').getByRole('link', { name: "Bandeau d'accueil", exact: true }).click()
  await m.getByLabel('Titre', { exact: true }).waitFor()
  await capture(m, 'mobile--editeur-bandeau')
  await m.getByRole('tab', { name: 'Aperçu' }).first().click()
  await m.frameLocator('iframe[title^="Aperçu"]').getByText(TITRE_1).first().waitFor({ timeout: 15000 })
  await capture(m, 'mobile--apercu')
  await m.goto(`${url}/admin/medias`)
  await m.getByText('logosf.png').first().waitFor()
  await capture(m, 'mobile--medias')
  await m.goto(`${url}/admin/reglement`)
  await m.locator('.ProseMirror').waitFor()
  await capture(m, 'mobile--reglement')
  await ctxm.close()

  if (erreurs.length) {
    console.log('\nErreurs relevées dans le navigateur :')
    for (const e of erreurs) console.log(`  - ${e}`)
    process.exitCode = 1
  } else {
    console.log('\nParcours réussi, aucune erreur dans le navigateur.')
  }
} catch (err) {
  console.error(err)
  process.exitCode = 1
} finally {
  await browser.close()
  await close()
}
