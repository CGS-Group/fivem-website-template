// Adresse publique du site (réglage « site.url ») : lue par tout ADMIN,
// modifiable par un ADMIN tant que SITE_URL n'est pas fournie par
// l'environnement (qui prime). Chaque changement est journalisé.
import { Hono } from 'hono'
import { z } from 'zod'
import type { Db } from '../db.ts'
import type { Env } from '../env.ts'
import { journaliser } from '../audit.ts'
import { normaliserAdresse, type AdresseSite } from '../adresse-site.ts'
import { HttpError, exigerRole, lireCorps, utilisateur, type AppEnv } from '../http.ts'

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
}

export function routesAdresseAdmin(db: Db, env: Env, adresse: AdresseSite, apresEcriture: () => void) {
  const app = new Hono<AppEnv>()

  const vue = async (actuelle: string): Promise<VueAdresse> => ({
    actuelle,
    enregistree: await adresse.reglage(),
    depuisEnv: Boolean(env.SITE_URL),
    callbackDiscord: `${actuelle}/api/auth/callback/discord`,
  })

  app.get('/', exigerRole('ADMIN'), async (c) => c.json(await vue(c.var.siteUrl)))

  app.put('/', exigerRole('ADMIN'), async (c) => {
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
    return c.json(await vue(origine))
  })

  return app
}
