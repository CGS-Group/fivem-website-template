// Lecture d'une réponse HTTP externe avec une taille maximale : le corps est
// lu morceau par morceau et la lecture s'arrête dès que la limite est
// dépassée (une réponse sans Content-Length ne peut pas remplir la mémoire).

/** Corps de la réponse en texte, ou null s'il dépasse `max` octets. */
export async function lireTexteBorne(res: Response, max: number): Promise<string | null> {
  const annonce = Number(res.headers.get('content-length') ?? 0)
  if (annonce > max) {
    await res.body?.cancel().catch(() => {})
    return null
  }
  if (!res.body) return ''
  const lecteur = res.body.getReader()
  const morceaux: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await lecteur.read()
    if (done) break
    total += value.byteLength
    if (total > max) {
      await lecteur.cancel().catch(() => {})
      return null
    }
    morceaux.push(value)
  }
  return Buffer.concat(morceaux).toString('utf8')
}
