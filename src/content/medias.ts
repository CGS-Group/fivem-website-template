// Constantes des médias téléversés, partagées par le serveur (génération) et
// le site (choix de la variante). Fichier sans dépendance.

/** Largeurs des variantes générées à l'envoi (le fichier principal fait au plus 1920 px). */
export const LARGEURS_MEDIA = [640, 1280] as const

/** Adresse d'un média téléversé : /uploads/<32 hex>.webp */
export const RE_URL_MEDIA = /^\/uploads\/[a-f0-9]{32}\.webp$/
