// Journal minimal du serveur (console), sans dépendance. Les caractères de
// contrôle du message (retours à la ligne, séquences ANSI…) sont échappés :
// un chemin de requête ne peut pas forger une fausse ligne de journal.
type Niveau = 'info' | 'warn' | 'error'

const CONTROLE = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g

/** Échappe les caractères de contrôle (« \n » devient « \u000a »). */
export function neutraliser(texte: string): string {
  return texte.replace(CONTROLE, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)
}

function ecrire(niveau: Niveau, message: string, extra?: unknown): void {
  const ligne = `[${new Date().toISOString()}] ${niveau.toUpperCase().padEnd(5)} ${neutraliser(message)}`
  const sortie = niveau === 'error' ? console.error : niveau === 'warn' ? console.warn : console.log
  if (extra === undefined) sortie(ligne)
  // Pile d'une erreur : sur plusieurs lignes, comme Node l'affiche.
  else sortie(ligne, extra instanceof Error ? (extra.stack ?? neutraliser(extra.message)) : typeof extra === 'string' ? neutraliser(extra) : extra)
}

export const log = {
  info: (m: string, extra?: unknown) => ecrire('info', m, extra),
  warn: (m: string, extra?: unknown) => ecrire('warn', m, extra),
  error: (m: string, extra?: unknown) => ecrire('error', m, extra),
}
