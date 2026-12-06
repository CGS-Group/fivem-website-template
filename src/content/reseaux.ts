// Réseaux sociaux proposés dans les réglages. Le pied de page affiche
// l'invitation Discord puis ces réseaux, dans l'ordre des réglages, avec la
// couleur de marque de chacun au survol (icônes : src/components/Footer.tsx).
export const RESEAUX = [
  { id: 'tiktok', label: 'TikTok', couleur: '#ff0050' },
  { id: 'top-serveurs', label: 'Top Serveur', couleur: '#F59E0B' },
  { id: 'instagram', label: 'Instagram', couleur: '#E1306C' },
  { id: 'youtube', label: 'YouTube', couleur: '#FF0000' },
  { id: 'x', label: 'X', couleur: '#E7E9EA' },
  { id: 'twitch', label: 'Twitch', couleur: '#9146FF' },
] as const

export type IdReseau = (typeof RESEAUX)[number]['id']

export const DISCORD = { label: 'Discord', couleur: '#5865F2' } as const
