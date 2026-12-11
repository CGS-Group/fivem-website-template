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
  let brute = ip.trim()
  // Valeur vide : jamais une clé partagée vide.
  if (!brute) return 'inconnue'
  // « [::1] » ou « [::1]:443 » : adresse entre crochets, port ignoré.
  const crochets = /^\[([^\]]+)\](?::\d+)?$/.exec(brute)
  if (crochets) brute = crochets[1]!
  // « 1.2.3.4:80 » : port ignoré.
  const avecPort = /^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/.exec(brute)
  if (avecPort) brute = avecPort[1]!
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
  /** Borne inférieure des fins de fenêtre : avant elle, aucune fenêtre n'est expirée. */
  private premiereFin = Infinity
  /**
   * Curseur sur les clés dans l'ordre d'ouverture, gardé d'une éviction à
   * l'autre : un nouvel itérateur à chaque fois reparcourrait les entrées
   * supprimées en tête de table (coût quadratique quand elle est pleine).
   */
  private curseur: Iterator<string> | null = null

  constructor(private readonly entreesMax = ENTREES_MAX_LIMITEUR) {}

  /** Annule la dernière requête comptée pour `cle` (requête refusée sans avoir rien fait). */
  rendre(cle: string): void {
    const f = this.fenetres.get(cle)
    if (f && f.compte > 0) f.compte--
  }

  /** Compte une requête ; renvoie le nombre de secondes à attendre si la limite est dépassée, sinon 0. */
  consommer(cle: string, limite: number, fenetreSecondes: number, maintenant = Date.now()): number {
    this.collecter(maintenant)
    const f = this.fenetres.get(cle)
    if (!f || f.fin <= maintenant) {
      // Réinsérée en fin de table : l'ordre de la table est celui d'ouverture
      // des fenêtres (pas de leur fin : leurs durées diffèrent selon la limite).
      this.fenetres.delete(cle)
      if (this.fenetres.size >= this.entreesMax) {
        // Table pleine : les fenêtres expirées d'abord, la plus anciennement
        // ouverte seulement s'il n'en reste aucune (un compteur bloqué récent
        // n'est pas remis à zéro tant que d'autres peuvent partir).
        if (maintenant >= this.premiereFin) this.collecter(maintenant, true)
        if (this.fenetres.size >= this.entreesMax) {
          const plusAncienne = this.plusAncienne()
          if (plusAncienne !== undefined) this.fenetres.delete(plusAncienne)
        }
      }
      const fin = maintenant + fenetreSecondes * 1000
      this.fenetres.set(cle, { compte: 1, fin })
      if (fin < this.premiereFin) this.premiereFin = fin
      return 0
    }
    f.compte++
    return f.compte > limite ? Math.ceil((f.fin - maintenant) / 1000) : 0
  }

  /** Clé de la fenêtre ouverte le plus tôt parmi celles encore présentes. */
  private plusAncienne(): string | undefined {
    let suivante = this.curseur?.next()
    if (!suivante || suivante.done) {
      this.curseur = this.fenetres.keys()
      suivante = this.curseur.next()
    }
    return suivante.done ? undefined : suivante.value
  }

  /** Retire les fenêtres expirées (au plus une fois par minute, sauf si `forcer`). */
  private collecter(maintenant: number, forcer = false): void {
    if (!forcer && maintenant - this.derniereCollecte < 60_000) return
    this.derniereCollecte = maintenant
    let premiere = Infinity
    for (const [cle, f] of this.fenetres) {
      if (f.fin <= maintenant) this.fenetres.delete(cle)
      else if (f.fin < premiere) premiere = f.fin
    }
    this.premiereFin = premiere
  }
}
