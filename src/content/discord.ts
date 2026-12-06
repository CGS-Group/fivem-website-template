// Lien d'invitation Discord : code tiré du lien (discord.gg/xxx ou
// discord.com/invite/xxx). Module sans dépendance, partagé par le site et le
// serveur (route /api/public/discord-members).

/** Code d'invitation Discord tiré du lien, ou null si ce n'est pas une invitation. */
export function codeInvitationDiscord(lien: string): string | null {
  const m = lien.match(/^https:\/\/(?:www\.)?(?:discord\.gg|discord(?:app)?\.com\/invite)\/([A-Za-z0-9-]{2,64})\/?$/)
  return m ? m[1] : null
}
