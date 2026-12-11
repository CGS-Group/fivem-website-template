// Adresse publique du site (réglage « site.url ») : lue par tout ADMIN,
// modifiable par le propriétaire (OWNER) seul, tant que SITE_URL n'est pas
// fournie par l'environnement (qui prime). Après un changement, les écritures
// ne sont acceptées que depuis la nouvelle adresse (contrôle d'origine) : un
// ADMIN ne peut donc pas basculer le site vers une origine qu'il contrôle et
// bloquer le propriétaire. En cas d'erreur, SITE_URL permet de reprendre la
// main. Chaque changement est journalisé.
import { Hono } from 'hono'
import { z } from 'zod'
import type { Db } from '../db.ts'
import type { Env } from '../env.ts'
import { journaliser } from '../audit.ts'
import { normaliserAdresse, type AdresseSite } from '../adresse-site.ts'
import { HttpError, exigerRole, lireCorps, utilisateur, type AppEnv } from '../http.ts'
import type { Role } from '../roles.ts'

const CorpsAdresse = z.object({ siteUrl: z.string().trim().min(1).max(300) })

export interface VueAdresse {
  /** Adresse utilisée pour cette requête (liens absolus, callback Discord). */
  actuelle: string
  /** Adresse enregistrée par l'assistant ou les réglages. */
  enregistree: string | null
  /** SITE_URL est définie : l'adresse n'est pas modifiable ici. */
  depuisEnv: boolean
  /** URL de redirection à déclarer dans l'application Discord. */
  callbackDiscord: string
  /** Le compte connecté peut enregistrer l'adresse (propriétaire, sans SITE_URL). */
  modifiable: boolean
}

export function routesAdresseAdmin(db: Db, env: Env, adresse: AdresseSite, apresEcriture: () => void) {
  const app = new Hono<AppEnv>()

  const vue = async (actuelle: string, role: Role): Promise<VueAdresse> => ({
    actuelle,
    enregistree: await adresse.reglage(),
    depuisEnv: Boolean(env.SITE_URL),
    callbackDiscord: `${actuelle}/api/auth/callback/discord`,
    modifiable: !env.SITE_URL && role === 'OWNER',
  })

  app.get('/', exigerRole('ADMIN'), async (c) => c.json(await vue(c.var.siteUrl, (await utilisateur(c)).role)))

  app.put('/', exigerRole('OWNER'), async (c) => {
    if (env.SITE_URL) {
      throw new HttpError(409, 'L\'adresse est fixée par la variable d\'environnement SITE_URL', 'site_url_from_env')
    }
    const { siteUrl } = await lireCorps(c, CorpsAdresse)
    const origine = normaliserAdresse(siteUrl)
    if (!origine) {
      throw new HttpError(422, 'Adresse invalide : http(s)://domaine, sans chemin (ex. https://mon-serveur.fr)', 'validation_failed', [
        { chemin: 'siteUrl', message: 'Adresse invalide' },
      ])
    }
    const avant = await adresse.reglage()
    await adresse.enregistrer(origine)
    apresEcriture()
    const u = await utilisateur(c)
    await journaliser(db, {
      action: 'UPDATED',
      entityType: 'SETTINGS',
      entityId: 'site.url',
      entityName: 'Adresse du site',
      userId: u.id,
      details: { de: avant, vers: origine },
    })
    return c.json(await vue(origine, u.role))
  })

  return app
}
