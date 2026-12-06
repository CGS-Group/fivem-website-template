// Une seule connexion SQLite : une requête lancée pendant une transaction
// interactive ne doit pas s'exécuter dans cette transaction.
import { afterAll, beforeAll, expect, it } from 'vitest'
import type { Db } from './db.ts'
import { creerBaseTest } from './test/outils.ts'

let db: Db
let fermer: () => Promise<void>
beforeAll(async () => {
  ;({ db, fermer } = await creerBaseTest())
})
afterAll(async () => fermer())

it('une écriture concurrente survit à l\'annulation d\'une transaction', async () => {
  let entree!: () => void
  const dansTransaction = new Promise<void>((r) => (entree = r))
  const transaction = db
    .$transaction(async (tx) => {
      await tx.setting.create({ data: { key: 'dans-tx', value: 1 } })
      entree()
      await new Promise((r) => setTimeout(r, 30))
      throw new Error('annulation volontaire')
    })
    .catch((err: Error) => err.message)

  await dansTransaction
  await db.setting.create({ data: { key: 'hors-tx', value: 2 } })
  expect(await transaction).toBe('annulation volontaire')

  expect(await db.setting.findUnique({ where: { key: 'dans-tx' } })).toBeNull()
  expect(await db.setting.findUnique({ where: { key: 'hors-tx' } })).not.toBeNull()
})
