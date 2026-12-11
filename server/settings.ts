// Réglages clé/valeur (table Setting, valeur JSON). Les secrets y sont
// stockés chiffrés (cf. crypto.ts).
import type { Db } from './db.ts'

export const CLES = {
  discordClientId: 'discord.clientId',
  /** Secret de l'appli Discord, chiffré (clé dérivée d'AUTH_SECRET). */
  discordClientSecret: 'discord.clientSecret',
  /** Adresse publique du site, enregistrée par l'assistant ou les réglages (cf. adresse-site.ts). */
  siteUrl: 'site.url',
  /** Marqueur unique posé quand l'assistant a désigné le propriétaire. */
  setupOwner: 'setup.owner',
  /**
   * Mode secours : identifiants Discord ressaisis, aucune connexion réussie
   * depuis (le mode reste ouvert pour corriger une erreur ; cf. setup.ts).
   */
  secoursEnAttente: 'setup.secoursEnAttente',
} as const

async function lireReglage<T = unknown>(db: Db, cle: string): Promise<T | null> {
  const ligne = await db.setting.findUnique({ where: { key: cle } })
  return (ligne?.value as T | undefined) ?? null
}

export async function ecrireReglage(db: Db, cle: string, valeur: unknown): Promise<void> {
  await db.setting.upsert({
    where: { key: cle },
    create: { key: cle, value: valeur as object },
    update: { value: valeur as object },
  })
}

export async function lireReglageTexte(db: Db, cle: string): Promise<string | null> {
  const v = await lireReglage(db, cle)
  return typeof v === 'string' && v ? v : null
}
