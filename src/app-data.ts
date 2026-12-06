// Données transmises par le serveur à la page : configuration du site,
// contenu nécessaire à la page (réglages et sections) et, pour
// l'administration, l'état de la session ou de l'assistant. Le serveur
// les place dans un bloc <script type="application/json"> (non exécuté,
// compatible avec la CSP) ; le navigateur les relit avant l'hydratation.
import { createContext } from 'react'
import { DEFAULT_SITE_CONFIG, type SiteConfig } from './config'
import type { AdminState, SetupState } from './admin/types'
import type { ContenuPage } from './content/contexte'

export interface AppData {
  site: SiteConfig
  contenu: ContenuPage
  admin?: AdminState
  setup?: SetupState
}

export const APP_DATA_ID = 'app-data'

export const AppDataContext = createContext<AppData>({ site: DEFAULT_SITE_CONFIG } as AppData)

/** Lit les données de la page (navigateur). */
export function lireAppData(): AppData {
  const el = typeof document !== 'undefined' ? document.getElementById(APP_DATA_ID) : null
  if (el?.textContent) {
    try {
      const data = JSON.parse(el.textContent) as AppData
      if (data?.site?.siteUrl) return data
    } catch {
      /* bloc illisible : configuration par défaut */
    }
  }
  // Bloc absent (page non servie par le serveur du site) : le contenu manque,
  // l'application affiche son message d'erreur.
  return { site: { ...DEFAULT_SITE_CONFIG, siteUrl: window.location.origin } } as AppData
}
