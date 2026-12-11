import { describe, expect, it } from 'vitest'
import { aLeRole, calculerRole, normaliserRole, refusChangementRole, roleApresChangementManuel, roleDesSources, roleVientDuServeur, type ConfigRoles } from './roles.ts'
import { idDiscord } from './test/outils.ts'

const ADMIN_ROLE = idDiscord(500)
const EDITOR_ROLE = idDiscord(501)
const moi = idDiscord(1)
const autre = idDiscord(2)

const aucune: ConfigRoles = { adminIds: [], guild: null }
const liste: ConfigRoles = { adminIds: [moi], guild: null }
const serveur: ConfigRoles = { adminIds: [], guild: { adminRoleId: ADMIN_ROLE, editorRoleId: EDITOR_ROLE } }

describe('attribution des rôles', () => {
  it('ADMIN_DISCORD_IDS : un ID listé devient ADMIN, les autres USER', () => {
    expect(calculerRole('USER', moi, [], liste)).toBe('ADMIN')
    expect(calculerRole('USER', autre, [], liste)).toBe('USER')
  })

  it('un ID retiré de la liste perd ses droits à la connexion suivante', () => {
    expect(calculerRole('ADMIN', autre, [], liste)).toBe('USER')
  })

  it('rôles du serveur Discord : rôle admin → ADMIN, rôle éditeur → EDITOR', () => {
    expect(calculerRole('USER', moi, [ADMIN_ROLE], serveur)).toBe('ADMIN')
    expect(calculerRole('USER', moi, [EDITOR_ROLE], serveur)).toBe('EDITOR')
    expect(calculerRole('USER', moi, [EDITOR_ROLE, ADMIN_ROLE], serveur)).toBe('ADMIN')
    expect(calculerRole('EDITOR', moi, [], serveur)).toBe('USER')
  })

  it('les deux sources se cumulent (le plus haut rôle l\'emporte)', () => {
    const mixte: ConfigRoles = { adminIds: [moi], guild: { editorRoleId: EDITOR_ROLE } }
    expect(calculerRole('USER', moi, [EDITOR_ROLE], mixte)).toBe('ADMIN')
    expect(calculerRole('USER', autre, [EDITOR_ROLE], mixte)).toBe('EDITOR')
  })

  it('le propriétaire n\'est jamais rétrogradé', () => {
    expect(calculerRole('OWNER', autre, [], liste)).toBe('OWNER')
    expect(calculerRole('OWNER', autre, [], serveur)).toBe('OWNER')
  })

  it('sans source configurée, le rôle effectif est le rôle manuel (AUTH-1 : variable retirée)', () => {
    expect(calculerRole('ADMIN', moi, [], aucune)).toBe('USER')
    expect(calculerRole('ADMIN', moi, [], aucune, 'EDITOR')).toBe('EDITOR')
    expect(calculerRole('USER', moi, [ADMIN_ROLE], aucune)).toBe('USER')
    expect(calculerRole('OWNER', moi, [], aucune)).toBe('OWNER')
  })

  it('rôle venu des rôles du serveur Discord (session courte)', () => {
    expect(roleVientDuServeur('ADMIN', moi, [ADMIN_ROLE], serveur)).toBe(true)
    expect(roleVientDuServeur('ADMIN', moi, [ADMIN_ROLE], serveur, 'ADMIN')).toBe(false)
    expect(roleVientDuServeur('ADMIN', moi, [ADMIN_ROLE], serveur, 'EDITOR')).toBe(true)
    expect(roleVientDuServeur('ADMIN', moi, [ADMIN_ROLE], { ...serveur, adminIds: [moi] })).toBe(false)
    expect(roleVientDuServeur('OWNER', moi, [ADMIN_ROLE], serveur)).toBe(false)
    expect(roleVientDuServeur('ADMIN', moi, [], liste)).toBe(false)
    expect(roleVientDuServeur('USER', moi, [], serveur)).toBe(false)
  })

  it('une valeur inconnue en base vaut USER', () => {
    expect(normaliserRole('SUPERADMIN')).toBe('USER')
    expect(calculerRole('SUPERADMIN', autre, [], aucune)).toBe('USER')
  })

  it('hiérarchie : OWNER > ADMIN > EDITOR > USER', () => {
    expect(aLeRole('OWNER', 'ADMIN')).toBe(true)
    expect(aLeRole('ADMIN', 'EDITOR')).toBe(true)
    expect(aLeRole('EDITOR', 'ADMIN')).toBe(false)
    expect(aLeRole('USER', 'EDITOR')).toBe(false)
    expect(aLeRole(undefined, 'EDITOR')).toBe(false)
  })
})

describe('rôle donné à la main', () => {
  it('rôle effectif = le plus haut entre les sources et le rôle manuel', () => {
    expect(calculerRole('USER', autre, [], liste, 'EDITOR')).toBe('EDITOR')
    expect(calculerRole('USER', moi, [], liste, 'EDITOR')).toBe('ADMIN')
    expect(roleApresChangementManuel('EDITOR', 'ADMIN')).toBe('ADMIN')
    expect(roleApresChangementManuel(null, 'EDITOR')).toBe('EDITOR')
    expect(roleApresChangementManuel(null, null)).toBe('USER')
    expect(roleApresChangementManuel('ADMIN', null)).toBe('ADMIN')
  })

  it('le rôle manuel survit à la connexion suivante', () => {
    expect(calculerRole('EDITOR', autre, [], serveur, 'EDITOR')).toBe('EDITOR')
    expect(calculerRole('EDITOR', autre, [], serveur, null)).toBe('USER')
  })

  it('le propriétaire n\'est jamais rétrogradé automatiquement', () => {
    expect(calculerRole('OWNER', autre, [], serveur, null)).toBe('OWNER')
    expect(roleDesSources(autre, [], aucune)).toBeNull()
  })

  const base = { cibleManuel: null, nombreOwners: 2 } as const
  it('seul un ADMIN change un rôle ; seul un OWNER nomme ou retire un ADMIN', () => {
    expect(refusChangementRole({ ...base, acteur: 'EDITOR', cible: 'USER', nouveau: 'EDITOR', resultat: 'EDITOR' })?.status).toBe(403)
    expect(refusChangementRole({ ...base, acteur: 'ADMIN', cible: 'USER', nouveau: 'EDITOR', resultat: 'EDITOR' })).toBeNull()
    expect(refusChangementRole({ ...base, acteur: 'ADMIN', cible: 'USER', nouveau: 'ADMIN', resultat: 'ADMIN' })?.status).toBe(403)
    expect(refusChangementRole({ ...base, acteur: 'ADMIN', cible: 'ADMIN', nouveau: null, resultat: 'USER' })?.status).toBe(403)
    expect(refusChangementRole({ ...base, acteur: 'ADMIN', cible: 'EDITOR', cibleManuel: 'ADMIN', nouveau: null, resultat: 'USER' })?.status).toBe(403)
    expect(refusChangementRole({ ...base, acteur: 'ADMIN', cible: 'OWNER', nouveau: 'EDITOR', resultat: 'EDITOR' })?.status).toBe(403)
    expect(refusChangementRole({ ...base, acteur: 'OWNER', cible: 'USER', nouveau: 'ADMIN', resultat: 'ADMIN' })).toBeNull()
    // AUTH-2 : le rôle effectif qui résulterait du changement compte aussi.
    expect(refusChangementRole({ ...base, acteur: 'ADMIN', cible: 'USER', nouveau: 'EDITOR', resultat: 'ADMIN' })?.status).toBe(403)
    expect(refusChangementRole({ ...base, acteur: 'OWNER', cible: 'OWNER', nouveau: 'ADMIN', resultat: 'ADMIN' })).toBeNull()
  })

  it('le dernier propriétaire ne peut pas être retiré', () => {
    expect(
      refusChangementRole({ acteur: 'OWNER', cible: 'OWNER', cibleManuel: null, nouveau: 'ADMIN', resultat: 'ADMIN', nombreOwners: 1 })?.status,
    ).toBe(409)
  })
})
