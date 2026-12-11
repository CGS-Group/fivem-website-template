// Chiffrement des secrets stockés en base (secret de l'appli Discord saisi
// dans l'assistant) et signature des cookies internes. Les clés sont dérivées
// d'AUTH_SECRET (HKDF-SHA256), une clé par usage.
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto'

const SEL = 'fivem-website-template'
/** AES-256-GCM : IV de 12 octets, étiquette d'authentification de 16 octets. */
const LONGUEUR_IV = 12
const LONGUEUR_TAG = 16

function deriverCle(authSecret: string, usage: string): Buffer {
  return Buffer.from(hkdfSync('sha256', authSecret, SEL, usage, 32))
}

/** Chiffre (AES-256-GCM) : « v1.<iv>.<tag>.<chiffré> » en base64url. */
export function chiffrer(clair: string, authSecret: string, usage: string): string {
  const iv = randomBytes(LONGUEUR_IV)
  const cipher = createCipheriv('aes-256-gcm', deriverCle(authSecret, usage), iv, { authTagLength: LONGUEUR_TAG })
  cipher.setAAD(Buffer.from(usage))
  const chiffre = Buffer.concat([cipher.update(clair, 'utf8'), cipher.final()])
  return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), chiffre.toString('base64url')].join('.')
}

/** Déchiffre une valeur produite par `chiffrer`. Lève une erreur si la clé ou la valeur ne correspondent pas. */
export function dechiffrer(jeton: string, authSecret: string, usage: string): string {
  const [version, iv, tag, chiffre] = jeton.split('.')
  if (version !== 'v1' || !iv || !tag || chiffre === undefined) throw new Error('valeur chiffrée illisible')
  const ivOctets = Buffer.from(iv, 'base64url')
  const tagOctets = Buffer.from(tag, 'base64url')
  // Longueurs exactes (cf. SEC-4) : une étiquette tronquée affaiblirait le
  // contrôle d'intégrité.
  if (ivOctets.length !== LONGUEUR_IV || tagOctets.length !== LONGUEUR_TAG) throw new Error('valeur chiffrée illisible')
  const decipher = createDecipheriv('aes-256-gcm', deriverCle(authSecret, usage), ivOctets, { authTagLength: LONGUEUR_TAG })
  decipher.setAAD(Buffer.from(usage))
  decipher.setAuthTag(tagOctets)
  return Buffer.concat([decipher.update(Buffer.from(chiffre, 'base64url')), decipher.final()]).toString('utf8')
}

/** Signe une valeur courte (HMAC-SHA256) : « <valeur>.<signature> ». */
export function signer(valeur: string, authSecret: string, usage: string): string {
  const sig = createHmac('sha256', deriverCle(authSecret, usage)).update(valeur).digest('base64url')
  return `${valeur}.${sig}`
}

/** Vérifie une valeur signée ; renvoie la valeur d'origine ou null. */
export function verifierSignature(signe: string, authSecret: string, usage: string): string | null {
  const i = signe.lastIndexOf('.')
  if (i <= 0) return null
  const valeur = signe.slice(0, i)
  const attendu = Buffer.from(signer(valeur, authSecret, usage).slice(i + 1))
  const recu = Buffer.from(signe.slice(i + 1))
  return attendu.length === recu.length && timingSafeEqual(attendu, recu) ? valeur : null
}

/** Comparaison de chaînes en temps constant. */
export function egaliteConstante(a: string, b: string): boolean {
  const ha = createHmac('sha256', SEL).update(a).digest()
  const hb = createHmac('sha256', SEL).update(b).digest()
  return timingSafeEqual(ha, hb)
}
