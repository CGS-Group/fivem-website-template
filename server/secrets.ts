// Secrets internes générés au premier démarrage et conservés dans
// DATA_DIR/secrets.json (permissions 600) : AUTH_SECRET (si absent de
// l'environnement) et le code d'installation demandé par l'assistant /setup.
import fs from 'node:fs'
import path from 'node:path'
import { randomBytes, randomInt } from 'node:crypto'
import { z } from 'zod'

export const SECRETS_FILE = 'secrets.json'

const fichierSchema = z.object({
  version: z.literal(1),
  authSecret: z.string().min(32).optional(),
  setupCode: z.string().regex(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/).optional(),
  /**
   * Vrai dès qu'AUTH_SECRET a été fourni par l'environnement (le secret
   * lui-même n'est jamais écrit) : un retour au secret du fichier est signalé.
   */
  envAuthSecretVu: z.literal(true).optional(),
})
type FichierSecrets = z.infer<typeof fichierSchema>

export interface Secrets {
  authSecret: string
  /** D'où vient AUTH_SECRET : variable d'environnement ou fichier généré. */
  authSecretSource: 'env' | 'fichier'
  /** Vrai si AUTH_SECRET vient d'être généré (aucun secret ni dans l'environnement ni dans le fichier). */
  authSecretGenere: boolean
  /** Code à saisir dans l'assistant /setup (affiché dans les journaux au démarrage). */
  setupCode: string
  fichier: string
}

// Alphabet sans caractères ambigus (0/O, 1/I/L).
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

/** Code à usage unique au format XXXX-XXXX (code d'installation, code de secours). */
export function genererCodeInstallation(): string {
  let code = ''
  for (let i = 0; i < 8; i++) code += ALPHABET[randomInt(ALPHABET.length)]
  return `${code.slice(0, 4)}-${code.slice(4)}`
}

function genererAuthSecret(): string {
  return randomBytes(32).toString('base64url')
}

function lire(fichier: string): FichierSecrets | null {
  let brut: string
  try {
    brut = fs.readFileSync(fichier, 'utf8')
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw err
  }
  let json: unknown
  try {
    json = JSON.parse(brut)
  } catch {
    throw new Error(`${fichier} est illisible (JSON invalide). Corrigez-le ou supprimez-le pour en générer un nouveau.`)
  }
  const parsed = fichierSchema.safeParse(json)
  if (!parsed.success) {
    throw new Error(`${fichier} a un format inattendu. Corrigez-le ou supprimez-le pour en générer un nouveau.`)
  }
  return parsed.data
}

/** Écriture atomique (fichier temporaire puis renommage), permissions 600. */
function ecrire(fichier: string, contenu: FichierSecrets): void {
  const tmp = `${fichier}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(contenu, null, 2) + '\n', { mode: 0o600, flag: 'wx' })
  fs.renameSync(tmp, fichier)
  fs.chmodSync(fichier, 0o600)
}

/** Resserre les permissions d'un fichier trop ouvert (hors Windows). */
function verifierPermissions(fichier: string, avertir: (m: string) => void): void {
  if (process.platform === 'win32') return
  const mode = fs.statSync(fichier).mode & 0o777
  if (mode & 0o077) {
    fs.chmodSync(fichier, 0o600)
    avertir(`${fichier} était lisible par d'autres utilisateurs (${mode.toString(8)}) : permissions ramenées à 600.`)
  }
}

/** Mots des valeurs d'exemple (comparés en minuscules, sans séparateurs). */
const MOTS_EXEMPLE = [
  'changeme', 'changethis', 'changeit', 'replaceme', 'yoursecret', 'mysecret', 'supersecret', 'secretkey',
  'devsecret', 'testsecret', 'donotuse', 'insecure', 'password', 'example', 'placeholder',
]

/**
 * Vrai si un AUTH_SECRET fourni par l'environnement, assez long pour être
 * accepté (32 caractères au moins, cf. env.ts), est trivial : moins de 4
 * caractères distincts, motif court répété, suite de caractères (abcd…,
 * 1234…), blocs d'un même caractère répété (aaaabbbb…) ou valeur d'exemple
 * (change-me, dev-secret…). Les valeurs aléatoires usuelles (openssl rand
 * -base64 32 ou -hex 32, chiffres aléatoires) ne le sont jamais. Sert
 * seulement à avertir (cf. SEC-6) : le démarrage n'est pas refusé.
 */
export function secretTrivial(secret: string): boolean {
  const n = secret.length
  // Défense en profondeur : env.ts refuse déjà le démarrage sous 32 caractères.
  if (n < 32) return true
  if (new Set(secret).size < 4) return true
  for (let p = 1; p <= Math.min(16, Math.floor(n / 2)); p++) {
    let repete = true
    for (let i = p; i < n && repete; i++) repete = secret[i] === secret[i - p]
    if (repete) return true
  }
  let suites = 0
  let blocs = 1
  for (let i = 1; i < n; i++) {
    if (Math.abs(secret.charCodeAt(i) - secret.charCodeAt(i - 1)) === 1) suites++
    if (secret[i] !== secret[i - 1]) blocs++
  }
  if (suites > (n - 1) / 2) return true
  // Blocs de 3 caractères identiques ou plus en moyenne (aléatoire : à peine plus de 1).
  if (blocs * 3 <= n) return true
  const compact = secret.toLowerCase().replace(/[^a-z0-9]/g, '')
  return MOTS_EXEMPLE.some((mot) => compact.includes(mot))
}

/**
 * Charge les secrets internes, en générant ce qui manque. L'environnement
 * prime : un AUTH_SECRET fourni n'est jamais écrit sur disque.
 */
export function chargerSecrets(
  dataDir: string,
  envAuthSecret: string | undefined,
  avertir: (m: string) => void = console.warn,
): Secrets {
  fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 })
  const fichier = path.join(dataDir, SECRETS_FILE)
  const existant = lire(fichier)
  if (existant) verifierPermissions(fichier, avertir)

  const contenu: FichierSecrets = existant ?? { version: 1 }
  let modifie = !existant
  if (!contenu.setupCode) {
    contenu.setupCode = genererCodeInstallation()
    modifie = true
  }
  let authSecretGenere = false
  if (envAuthSecret) {
    // Secret devinable : avertissement à chaque démarrage, jamais le secret lui-même.
    if (secretTrivial(envAuthSecret)) {
      avertir(
        'ATTENTION : AUTH_SECRET (environnement) semble trivial (peu de caractères distincts, motif répété, suite, blocs répétés ou valeur d\'exemple) : un secret devinable permet de forger des sessions et de déchiffrer le secret Discord enregistré. Remplacez-le par une valeur aléatoire, par exemple la sortie de « openssl rand -base64 32 » (toutes les sessions seront fermées et le secret Discord sera à ressaisir dans /setup : cf. SECURITY.md).',
      )
    }
    // Rien n'est supprimé : un ancien secret resté dans le fichier est
    // seulement signalé (il redeviendrait actif si la variable disparaissait).
    if (contenu.authSecret && contenu.authSecret !== envAuthSecret) {
      avertir(
        `${fichier} contient encore un ancien authSecret, différent d'AUTH_SECRET (environnement) : il redeviendrait actif si la variable disparaissait. S'il a pu fuiter, retirez la ligne « authSecret » de ${fichier} (le serveur ne le fait pas lui-même).`,
      )
    }
    if (!contenu.envAuthSecretVu) {
      contenu.envAuthSecretVu = true
      modifie = true
    }
  } else {
    if (contenu.envAuthSecretVu) {
      avertir(
        contenu.authSecret
          ? `AUTH_SECRET n'est plus fourni par l'environnement : retour au secret enregistré dans ${fichier}, différent de celui utilisé jusqu'ici. Toutes les sessions sont fermées et le secret Discord enregistré peut devenir indéchiffrable (mode secours, cf. SECURITY.md). Si ce n'est pas voulu, redéfinissez AUTH_SECRET.`
          : `AUTH_SECRET n'est plus fourni par l'environnement : un nouveau secret est généré dans ${fichier}. Toutes les sessions sont fermées et le secret Discord enregistré devient indéchiffrable (mode secours, cf. SECURITY.md). Si ce n'est pas voulu, redéfinissez AUTH_SECRET.`,
      )
      delete contenu.envAuthSecretVu
      modifie = true
    }
    if (!contenu.authSecret) {
      contenu.authSecret = genererAuthSecret()
      authSecretGenere = true
      modifie = true
    }
  }
  if (!existant) {
    // Création exclusive : si un autre processus vient de créer le fichier, on
    // relit le sien plutôt que d'écraser des secrets déjà utilisés.
    try {
      fs.writeFileSync(fichier, JSON.stringify(contenu, null, 2) + '\n', { mode: 0o600, flag: 'wx' })
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err
      return chargerSecrets(dataDir, envAuthSecret, avertir)
    }
  } else if (modifie) {
    ecrire(fichier, contenu)
  }

  return {
    authSecret: envAuthSecret ?? contenu.authSecret!,
    authSecretSource: envAuthSecret ? 'env' : 'fichier',
    authSecretGenere,
    setupCode: contenu.setupCode!,
    fichier,
  }
}
