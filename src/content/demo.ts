// Valeurs de démonstration propres au serveur d'origine (Brawling Block),
// reprises dans le contenu par défaut (defaults.ts). C'est le seul fichier
// autorisé à les citer (tools/check-forbidden.mjs) : un nouveau serveur les
// remplace depuis l'administration (Réglages du site).
export const DEMO = {
  domaine: 'brawlingblock.fr',
  hebergeur: { nom: 'Rapid-Host', url: 'https://rapid-host.fr', domaine: 'rapid-host.fr' },
  fivem: 'k5bd9d',
} as const
