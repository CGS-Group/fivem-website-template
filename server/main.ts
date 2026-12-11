// Démarrage du serveur : environnement, secrets, sauvegarde et migrations de
// la base, puis écoute HTTP. Utilisé par server/index.ts (production) et
// server/dev.ts (développement, avec Vite).
import fs from 'node:fs'
import path from 'node:path'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { getRequestListener } from '@hono/node-server'
import { EnvError, loadEnv } from './env.ts'
import { chargerSecrets, genererCodeInstallation } from './secrets.ts'
import { ouvrirBase } from './db.ts'
import { appliquerMigrations, cheminBase, resserrerDroits, sauvegarderBase } from './migrate.ts'
import { creerGestionnaireAuth, planifierPurgeSessions, recalculerRoles } from './auth.ts'
import { creerApp } from './app.ts'
import { avertirSecretNeuf, etatSecours, installationTerminee, modeSetup } from './setup.ts'
import { CLES, lireReglageTexte } from './settings.ts'
import type { SourcesRendu } from './ssr.ts'
import { log } from './log.ts'

type Intermediaire = (req: IncomingMessage, res: ServerResponse, suite: () => void) => void

export interface OptionsDemarrage {
  /** Racine de l'application (prisma.config.ts, prisma/). */
  racine: string
  dev: boolean
  /** Sources du rendu serveur ; reçoit le serveur HTTP (Vite y branche son WebSocket en dev). */
  sources: (serveur: Server) => Promise<{ sources: SourcesRendu; intermediaire?: Intermediaire }>
  dossierStatique: string | null
}

export async function demarrer(opts: OptionsDemarrage): Promise<Server> {
  // Fichier .env facultatif dans le dossier courant ; les variables déjà
  // définies dans l'environnement priment.
  if (fs.existsSync('.env')) process.loadEnvFile('.env')
  let env
  try {
    env = loadEnv()
  } catch (err) {
    if (err instanceof EnvError) {
      log.error(err.message)
      process.exit(1)
    }
    throw err
  }

  // Fichiers créés par le serveur privés (600, dossiers 700) : base recréée
  // par une migration, fichiers -wal et -shm, sauvegardes, images envoyées.
  // Posé avant les secrets, la sauvegarde et les migrations.
  if (process.platform !== 'win32') process.umask(0o077)

  const secrets = chargerSecrets(env.dataDir, env.AUTH_SECRET, (m) => log.warn(m))
  if (secrets.authSecretSource === 'fichier') log.info(`Secrets internes : ${secrets.fichier}`)

  const databaseUrl = env.DATABASE_URL ?? `file:${path.join(env.dataDir, 'app.db')}`
  const fichierBase = cheminBase(databaseUrl)
  fs.mkdirSync(path.dirname(fichierBase), { recursive: true })
  const sauvegarde = await sauvegarderBase(fichierBase, path.join(env.dataDir, 'backups'))
  if (sauvegarde) log.info(`Sauvegarde de la base : ${sauvegarde}`)
  appliquerMigrations(opts.racine, databaseUrl)

  const db = await ouvrirBase(databaseUrl)
  // Base ouverte (fichiers -wal et -shm créés) : droits ramenés à 700 / 600 (cf. SEC-3).
  resserrerDroits(env.dataDir, fichierBase, (m) => log.warn(m))
  // Secret neuf alors que la base contient déjà une installation (cf. SEC-2).
  await avertirSecretNeuf(db, secrets, (m) => log.warn(m))
  // Rôles recalculés avec la configuration courante (ID retiré de
  // ADMIN_DISCORD_IDS…) : un rôle qui baisse ferme les sessions du compte.
  const rolesModifies = await recalculerRoles(db, env)
  if (rolesModifies > 0) log.info(`Rôles recalculés au démarrage : ${rolesModifies} compte(s) modifié(s)`)
  // Sessions expirées supprimées maintenant, puis chaque jour (cf. SEC-5).
  const purgeSessions = planifierPurgeSessions(db)
  const auth = creerGestionnaireAuth(db, env, secrets)

  const serveur = createServer()
  const { sources, intermediaire } = await opts.sources(serveur)
  // Code du mode secours : tiré à chaque démarrage, jamais écrit sur le disque.
  const codeSecours = genererCodeInstallation()
  const app = creerApp({ db, env, secrets, auth, sources, dossierStatique: opts.dossierStatique, dev: opts.dev, codeSecours })
  const ecouteur = getRequestListener(app.fetch)
  serveur.on('request', (req, res) => {
    if (intermediaire) intermediaire(req, res, () => void ecouteur(req, res))
    else void ecouteur(req, res)
  })

  await new Promise<void>((resolve, reject) => {
    serveur.once('error', reject)
    serveur.listen(env.PORT, env.HOST, () => resolve())
  })
  const adresse = serveur.address()
  const port = typeof adresse === 'object' && adresse ? adresse.port : env.PORT
  log.info(`Site disponible sur http://${env.HOST === '0.0.0.0' ? 'localhost' : env.HOST}:${port}`)

  const installee = await installationTerminee(db)
  if (installee && !env.SITE_URL && !(await lireReglageTexte(db, CLES.siteUrl))) {
    log.warn(
      'Adresse du site non enregistrée : elle est déduite de chaque requête (en-tête Host). Renseignez-la dans Administration > Réglages du site, ou définissez SITE_URL.',
    )
  }
  const secours = await etatSecours(db, env, auth)
  if (secours) {
    log.warn('')
    if (secours === 'ouvert') {
      log.warn('MODE SECOURS : le secret de l\'application Discord enregistré ne peut plus être déchiffré')
      log.warn('(AUTH_SECRET a changé, ou secrets.json a été perdu). Plus personne ne peut se connecter.')
      log.warn('  Ouvrez /setup et ressaisissez le Client ID et le Client Secret de l\'application Discord.')
    } else {
      log.warn('MODE SECOURS toujours ouvert : identifiants Discord ressaisis, aucune connexion réussie depuis.')
      log.warn('  Essayez de vous connecter ; en cas d\'erreur, ressaisissez-les dans /setup.')
    }
    log.warn(`  Code de secours : ${codeSecours}`)
    log.warn('  Ou bien fournissez DISCORD_CLIENT_ID et DISCORD_CLIENT_SECRET par l\'environnement.')
    log.warn('')
  }
  if (!installee) {
    const discord = await auth.identifiants().catch(() => null)
    log.info('')
    log.info('Installation à terminer : ouvrez /setup dans votre navigateur.')
    log.info(`  Code d'installation : ${secrets.setupCode}`)
    log.info(`  Application Discord : ${discord ? `configurée (${discord.source === 'env' ? 'variables d\'environnement' : 'assistant'})` : 'à configurer dans l\'assistant'}`)
    log.info(`  Propriétaire : ${{ 'premier-connecte': 'le premier compte connecté via l\'assistant', 'liste-admins': 'un compte de ADMIN_DISCORD_IDS', 'role-discord': 'un membre ayant DISCORD_ADMIN_ROLE_ID' }[modeSetup(env)]}`)
    log.info('')
  }

  const arreter = (signal: string) => {
    log.info(`${signal} reçu, arrêt du serveur`)
    clearInterval(purgeSessions)
    serveur.close(() => {
      void db.$disconnect().finally(() => process.exit(0))
    })
    setTimeout(() => process.exit(0), 5000).unref()
  }
  process.once('SIGTERM', () => arreter('SIGTERM'))
  process.once('SIGINT', () => arreter('SIGINT'))
  return serveur
}
