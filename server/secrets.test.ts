import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { chargerSecrets, SECRETS_FILE } from './secrets.ts'
import { chiffrer, dechiffrer, egaliteConstante, signer, verifierSignature } from './crypto.ts'

let dossier: string
beforeEach(() => {
  dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'fwt-secrets-'))
})
afterEach(() => fs.rmSync(dossier, { recursive: true, force: true }))

const posix = process.platform !== 'win32'

describe('secrets générés au premier démarrage', () => {
  it('crée secrets.json (600) avec AUTH_SECRET et le code d\'installation', () => {
    const s = chargerSecrets(path.join(dossier, 'data'), undefined, () => {})
    expect(s.authSecretSource).toBe('fichier')
    expect(s.authSecret.length).toBeGreaterThanOrEqual(43)
    expect(s.setupCode).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/)
    const fichier = path.join(dossier, 'data', SECRETS_FILE)
    const contenu = JSON.parse(fs.readFileSync(fichier, 'utf8'))
    expect(contenu.authSecret).toBe(s.authSecret)
    if (posix) {
      expect(fs.statSync(fichier).mode & 0o777).toBe(0o600)
      expect(fs.statSync(path.join(dossier, 'data')).mode & 0o777).toBe(0o700)
    }
  })

  it('relit les mêmes secrets aux démarrages suivants', () => {
    const a = chargerSecrets(dossier, undefined, () => {})
    const b = chargerSecrets(dossier, undefined, () => {})
    expect(b.authSecret).toBe(a.authSecret)
    expect(b.setupCode).toBe(a.setupCode)
  })

  it('AUTH_SECRET de l\'environnement prime et n\'est jamais écrit sur disque', () => {
    const duEnv = 'e'.repeat(40)
    const s = chargerSecrets(dossier, duEnv, () => {})
    expect(s.authSecret).toBe(duEnv)
    expect(s.authSecretSource).toBe('env')
    const brut = fs.readFileSync(path.join(dossier, SECRETS_FILE), 'utf8')
    expect(brut).not.toContain(duEnv)
    expect(JSON.parse(brut).authSecret).toBeUndefined()
  })

  it.skipIf(!posix)('resserre les permissions d\'un fichier trop ouvert', () => {
    chargerSecrets(dossier, undefined, () => {})
    const fichier = path.join(dossier, SECRETS_FILE)
    fs.chmodSync(fichier, 0o644)
    const avertissements: string[] = []
    chargerSecrets(dossier, undefined, (m) => avertissements.push(m))
    expect(fs.statSync(fichier).mode & 0o777).toBe(0o600)
    expect(avertissements).toHaveLength(1)
  })

  it('refuse un fichier illisible avec un message clair', () => {
    fs.writeFileSync(path.join(dossier, SECRETS_FILE), '{ pas du json', { mode: 0o600 })
    expect(() => chargerSecrets(dossier, undefined, () => {})).toThrow(/JSON invalide/)
  })

  it('complète un fichier partiel sans changer le secret existant', () => {
    const secret = 'f'.repeat(43)
    fs.writeFileSync(path.join(dossier, SECRETS_FILE), JSON.stringify({ version: 1, authSecret: secret }), { mode: 0o600 })
    const s = chargerSecrets(dossier, undefined, () => {})
    expect(s.authSecret).toBe(secret)
    expect(s.setupCode).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/)
  })
})

describe('chiffrement et signature', () => {
  const cle = 'k'.repeat(48)

  it('chiffre et déchiffre le secret Discord', () => {
    const jeton = chiffrer('secret-de-l-appli', cle, 'discord-client-secret')
    expect(jeton).toMatch(/^v1\./)
    expect(jeton).not.toContain('secret-de-l-appli')
    expect(dechiffrer(jeton, cle, 'discord-client-secret')).toBe('secret-de-l-appli')
  })

  it('échoue avec une autre clé, un autre usage ou une valeur altérée', () => {
    const jeton = chiffrer('valeur', cle, 'usage-a')
    expect(() => dechiffrer(jeton, 'z'.repeat(48), 'usage-a')).toThrow()
    expect(() => dechiffrer(jeton, cle, 'usage-b')).toThrow()
    const [v, iv, tag, ct] = jeton.split('.')
    const altere = [v, iv, tag, (ct![0] === 'A' ? 'B' : 'A') + ct!.slice(1)].join('.')
    expect(() => dechiffrer(altere, cle, 'usage-a')).toThrow()
  })

  it('vérifie les signatures', () => {
    const signe = signer('ok:123', cle, 'cookie')
    expect(verifierSignature(signe, cle, 'cookie')).toBe('ok:123')
    expect(verifierSignature(signe, cle, 'autre')).toBeNull()
    expect(verifierSignature('ok:999.' + signe.split('.').pop(), cle, 'cookie')).toBeNull()
    expect(egaliteConstante('ABCD', 'ABCD')).toBe(true)
    expect(egaliteConstante('ABCD', 'ABCE')).toBe(false)
  })
})
