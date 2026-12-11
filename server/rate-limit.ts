// Limitation de débit à fenêtre fixe, en mémoire (instance unique).
import { isIPv4, isIPv6 } from 'node:net'

/** Entrées gardées au plus : au-delà, la plus ancienne est évincée (mémoire bornée). */
export const ENTREES_MAX_LIMITEUR = 50_000

/** Les 8 groupes de 4 chiffres hexadécimaux d'une adresse IPv6 valide (IPv4 finale convertie). */
function groupesIpv6(ip: string): string[] {
  let texte = ip.toLowerCase()
  const finale = texte.slice(texte.lastIndexOf(':') + 1)
  if (isIPv4(finale)) {
    const [a, b, c, d] = finale.split('.').map(Number) as [number, number, number, number]
    texte = `${texte.slice(0, texte.length - finale.length)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`
  }
  const [gauche, droite] = texte.includes('::') ? texte.split('::') : [texte, undefined]
  const g = gauche ? gauche.split(':') : []
  const d = droite === undefined ? [] : droite ? droite.split(':') : []
  const milieu = droite === undefined ? [] : Array<string>(8 - g.length - d.length).fill('0')
  return [...g, ...milieu, ...d].map((x) => x.padStart(4, '0'))
}

/**
 * Clé d'une adresse cliente pour les limites de débit (et l'adresse transmise
 * à better-auth) : une adresse IPv6 est ramenée à son préfixe /64 (un seul
 * abonné en détient souvent tout le bloc), une adresse IPv4-mappée
 * (« ::ffff:a.b.c.d ») à son adresse IPv4. Le résultat reste une adresse
 * valide (forme développée, 64 derniers bits à zéro). Toute autre valeur est
 * rendue telle quelle.
 */
export function cleAdresseIp(ip: string): string {
  const brute = ip.trim()
  // Identifiant de zone (« fe80::1%eth0 ») : ignoré.
  const sansZone = brute.includes('%') ? brute.slice(0, brute.indexOf('%')) : brute
  if (isIPv4(sansZone)) return sansZone
  if (!isIPv6(sansZone)) return brute
  const groupes = groupesIpv6(sansZone)
  if (groupes.slice(0, 5).every((x) => x === '0000') && groupes[5] === 'ffff') {
    const [h, b] = [parseInt(groupes[6]!, 16), parseInt(groupes[7]!, 16)]
    return `${h >> 8}.${h & 0xff}.${b >> 8}.${b & 0xff}`
  }
  return [...groupes.slice(0, 4), '0000', '0000', '0000', '0000'].join(':')
}

export class LimiteurDebit {
  private fenetres = new Map<string, { compte: number; fin: number }>()
  private derniereCollecte = 0

  constructor(private readonly entreesMax = ENTREES_MAX_LIMITEUR) {}

  /** Compte une requête ; renvoie le nombre de secondes à attendre si la limite est dépassée, sinon 0. */
  consommer(cle: string, limite: number, fenetreSecondes: number, maintenant = Date.now()): number {
    this.collecter(maintenant)
    const f = this.fenetres.get(cle)
    if (!f || f.fin <= maintenant) {
      // Réinsérée en fin de table : l'ordre d'insertion reste celui des fenêtres ouvertes.
      this.fenetres.delete(cle)
      if (this.fenetres.size >= this.entreesMax) {
        const plusAncienne = this.fenetres.keys().next().value
        if (plusAncienne !== undefined) this.fenetres.delete(plusAncienne)
      }
      this.fenetres.set(cle, { compte: 1, fin: maintenant + fenetreSecondes * 1000 })
      return 0
    }
    f.compte++
    return f.compte > limite ? Math.ceil((f.fin - maintenant) / 1000) : 0
  }

  private collecter(maintenant: number): void {
    if (maintenant - this.derniereCollecte < 60_000) return
    this.derniereCollecte = maintenant
    for (const [cle, f] of this.fenetres) if (f.fin <= maintenant) this.fenetres.delete(cle)
  }
}
