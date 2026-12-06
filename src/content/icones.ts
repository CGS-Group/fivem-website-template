// Icônes proposées dans l'administration (noms lucide, en kebab-case). Les
// composants correspondants sont dans src/components/iconesContenu.ts : ce
// fichier ne contient que les noms, pour rester utilisable par le serveur et
// les schémas sans embarquer de composant.
export const NOMS_ICONES = [
  'zap',
  'shield',
  'shield-check',
  'users',
  'refresh-cw',
  'message-square',
  'star',
  'play',
  'book-open',
  'search',
  'heart',
  'trophy',
  'car',
  'crown',
  'gavel',
  'siren',
  'swords',
  'target',
  'flame',
  'gem',
  'gamepad-2',
  'music',
  'calendar',
  'map-pin',
  'clock',
  'lock',
  'briefcase',
  'skull',
  'sparkles',
  'globe',
  'coins',
  'handshake',
  'megaphone',
  'camera',
] as const

export type NomIcone = (typeof NOMS_ICONES)[number]
