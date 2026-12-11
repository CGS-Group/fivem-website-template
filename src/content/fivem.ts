// Code cfx.re du serveur FiveM (la fin de cfx.re/join/…). Un seul motif,
// partagé par les réglages du site, la variable FIVEM_SERVER_CODE et le relais
// de statut du serveur (cf. FIC-5). Module sans dépendance.

/** Code accepté, après mise en minuscules : 3 à 16 lettres ou chiffres. */
export const MOTIF_CODE_FIVEM = /^[a-z0-9]{3,16}$/

/** Code normalisé (espaces retirés, minuscules), ou null s'il ne suit pas le motif. */
export function normaliserCodeFivem(code: string | null | undefined): string | null {
  const c = (code ?? '').trim().toLowerCase()
  return MOTIF_CODE_FIVEM.test(c) ? c : null
}
