import { describe, expect, it } from 'vitest'
import { EnvError, loadEnv } from './env.ts'
import { idDiscord } from './test/outils.ts'

describe('variables d\'environnement', () => {
  it('aucune variable obligatoire', () => {
    const env = loadEnv({}, '/app')
    expect(env.PORT).toBe(3000)
    expect(env.dataDir).toBe('/app/data')
    expect(env.TRUST_PROXY).toBe(false)
    expect(env.ADMIN_DISCORD_IDS).toEqual([])
  })

  it('une variable vide compte comme absente', () => {
    expect(loadEnv({ SITE_URL: '', DISCORD_CLIENT_ID: ' ', PORT: '' }).SITE_URL).toBeUndefined()
  })

  it('normalise SITE_URL et lit les listes d\'ID', () => {
    const env = loadEnv({ SITE_URL: 'https://Mon-Serveur.fr/', ADMIN_DISCORD_IDS: `${idDiscord(1)}, ${idDiscord(2)}`, TRUST_PROXY: '1' })
    expect(env.SITE_URL).toBe('https://mon-serveur.fr')
    expect(env.ADMIN_DISCORD_IDS).toEqual([idDiscord(1), idDiscord(2)])
    expect(env.TRUST_PROXY).toBe(true)
  })

  it('messages clairs sur les valeurs invalides', () => {
    try {
      loadEnv({ SITE_URL: 'ftp://x', DISCORD_CLIENT_ID: idDiscord(3), DISCORD_EDITOR_ROLE_ID: idDiscord(4), AUTH_SECRET: 'court' })
      expect.unreachable()
    } catch (err) {
      expect(err).toBeInstanceOf(EnvError)
      const message = (err as Error).message
      expect(message).toMatch(/SITE_URL : doit commencer par http/)
      expect(message).toMatch(/DISCORD_CLIENT_SECRET : .*vont ensemble/)
      expect(message).toMatch(/DISCORD_EDITOR_ROLE_ID : exige DISCORD_GUILD_ID/)
      expect(message).toMatch(/AUTH_SECRET : au moins 32/)
    }
  })

  it('PostgreSQL n\'est pas encore pris en charge', () => {
    expect(() => loadEnv({ DATABASE_URL: 'postgresql://u:p@h/db' })).toThrow(/seul SQLite/)
  })
})
