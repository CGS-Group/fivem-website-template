// Configuration du site fournie par le serveur à chaque rendu (rendu serveur,
// puis hydratation avec les mêmes valeurs, cf. src/app-data.ts). Aucune valeur
// propre à un serveur ici : le contenu par défaut est dans
// src/content/defaults.ts.
import { createContext, useContext } from 'react'

export interface SiteConfig {
  /** Adresse publique du site, sans barre finale (déduite de la requête ou SITE_URL). */
  siteUrl: string
  /** Code cfx.re du serveur FiveM (FIVEM_SERVER_CODE, sinon réglages du site). */
  fivemServerCode: string
}

export const DEFAULT_SITE_CONFIG: SiteConfig = {
  siteUrl: 'http://localhost:3000',
  fivemServerCode: '',
}

export const SiteConfigContext = createContext<SiteConfig>(DEFAULT_SITE_CONFIG)

export function useSiteConfig(): SiteConfig {
  return useContext(SiteConfigContext)
}

/** Adresse publique du site, sans barre finale. */
export function useSiteUrl(): string {
  return useSiteConfig().siteUrl
}

/** Hôte du site (pour distinguer liens internes et externes). */
export function useSiteHost(): string {
  return new URL(useSiteConfig().siteUrl).host
}

/** Code du serveur FiveM. */
export function useFivemServerCode(): string {
  return useSiteConfig().fivemServerCode
}

/** Lien « rejoindre le serveur » ouvert par FiveM. */
export function useFivemJoinUrl(): string {
  return `https://cfx.re/join/${useFivemServerCode()}`
}
