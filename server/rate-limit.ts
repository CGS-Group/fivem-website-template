// Limitation de débit à fenêtre fixe, en mémoire (instance unique).
export class LimiteurDebit {
  private fenetres = new Map<string, { compte: number; fin: number }>()
  private derniereCollecte = 0

  /** Compte une requête ; renvoie le nombre de secondes à attendre si la limite est dépassée, sinon 0. */
  consommer(cle: string, limite: number, fenetreSecondes: number, maintenant = Date.now()): number {
    this.collecter(maintenant)
    const f = this.fenetres.get(cle)
    if (!f || f.fin <= maintenant) {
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
