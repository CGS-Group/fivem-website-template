// Données des pages d'administration et de l'assistant /setup, calculées par
// le serveur et transmises à la page (rendu serveur puis hydratation).

export type Role = 'OWNER' | 'ADMIN' | 'EDITOR' | 'USER'

export interface UtilisateurVue {
  id: string
  name: string
  image: string | null
  role: Role
}

export interface AdminState {
  /** home : connecté avec des droits ; login : non connecté ; forbidden : connecté sans droit. */
  view: 'home' | 'login' | 'forbidden'
  user: UtilisateurVue | null
  discordConfigured: boolean
  /** L'assistant /setup est encore ouvert (aucun propriétaire). */
  setupOpen: boolean
  /** Mode secours ouvert (secret Discord indéchiffrable, cf. SetupState). */
  discordSecours: boolean
  error: string | null
}

export interface SetupState {
  /** Adresse publique du site, enregistrée à l'installation (modifiable ensuite dans les réglages). */
  siteUrl: string
  /** L'adresse est fixée par la variable SITE_URL. */
  siteUrlFromEnv: boolean
  /** URL de redirection exacte à déclarer dans l'appli Discord. */
  callbackUrl: string
  discord: {
    configured: boolean
    /** ID et secret fournis par les variables d'environnement (non modifiables ici). */
    fromEnv: boolean
    clientId: string | null
  }
  /** Le code d'installation (ou de secours) a été saisi dans ce navigateur. */
  codeVerified: boolean
  /**
   * Mode secours : installation terminée mais secret Discord indéchiffrable
   * (AUTH_SECRET changé) ; seule l'étape « application Discord » est ouverte.
   */
  secours: boolean
  /** Mode secours : identifiants ressaisis, aucune connexion réussie depuis (ils restent modifiables). */
  secoursEnAttente: boolean
  user: { name: string; image: string | null } | null
  /**
   * Qui peut devenir propriétaire : le premier connecté, un ID de
   * ADMIN_DISCORD_IDS, ou un membre ayant le rôle administrateur du serveur Discord.
   */
  mode: 'premier-connecte' | 'liste-admins' | 'role-discord'
  eligible: boolean
  error: string | null
}
