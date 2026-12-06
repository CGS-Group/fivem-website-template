// Client Prisma sur SQLite via l'adaptateur officiel better-sqlite3 (Prisma 7).
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3'
import { PrismaClient } from './generated/prisma/client.ts'

export type Db = InstanceType<typeof PrismaClient>
export { Prisma } from './generated/prisma/client.ts'

type Fabrique = PrismaBetterSqlite3
type Adaptateur = Awaited<ReturnType<Fabrique['connect']>>
type Transaction = Awaited<ReturnType<Adaptateur['startTransaction']>>

/** Verrou asynchrone minimal (file d'attente FIFO). */
class Verrou {
  #queue: Promise<void> = Promise.resolve()

  /** Attend son tour ; renvoie la fonction qui libère le verrou. */
  prendre(): Promise<() => void> {
    let liberer!: () => void
    const tour = new Promise<void>((r) => (liberer = r))
    const attente = this.#queue.then(() => liberer)
    this.#queue = this.#queue.then(() => tour)
    return attente
  }

  async exclusif<T>(fn: () => Promise<T>): Promise<T> {
    const liberer = await this.prendre()
    try {
      return await fn()
    } finally {
      liberer()
    }
  }
}

/**
 * L'adaptateur better-sqlite3 n'a qu'une connexion : pendant une transaction
 * interactive, une requête d'une autre requête HTTP s'exécuterait DANS cette
 * transaction (et serait annulée avec elle en cas d'échec). On sérialise donc :
 * une requête hors transaction attend la fin de la transaction en cours.
 * Conséquence : à l'intérieur de `db.$transaction(async (tx) => …)`, n'utiliser
 * que `tx` (un appel à `db` attendrait la fin de la transaction, jusqu'au délai
 * d'expiration de Prisma).
 */
export function serialiserAdaptateur(fabrique: Fabrique): Fabrique {
  const connecter = fabrique.connect.bind(fabrique)
  return Object.assign(Object.create(fabrique) as Fabrique, {
    async connect(): Promise<Adaptateur> {
      const interne = await connecter()
      const verrou = new Verrou()
      const enveloppe: Partial<Adaptateur> = {
        queryRaw: (q) => verrou.exclusif(() => interne.queryRaw(q)),
        executeRaw: (q) => verrou.exclusif(() => interne.executeRaw(q)),
        executeScript: (s) => verrou.exclusif(() => interne.executeScript(s)),
        async startTransaction(niveau): Promise<Transaction> {
          const liberer = await verrou.prendre()
          let tx: Transaction
          try {
            tx = await interne.startTransaction(niveau)
          } catch (err) {
            liberer()
            throw err
          }
          let fini = false
          const terminer = (fn: () => Promise<void>) => async () => {
            try {
              await fn()
            } finally {
              if (!fini) {
                fini = true
                liberer()
              }
            }
          }
          const commit = terminer(() => tx.commit())
          const rollback = terminer(() => tx.rollback())
          return new Proxy(tx, {
            get(cible, prop) {
              if (prop === 'commit') return commit
              if (prop === 'rollback') return rollback
              const valeur = Reflect.get(cible, prop, cible)
              return typeof valeur === 'function' ? valeur.bind(cible) : valeur
            },
          })
        },
      }
      return new Proxy(interne, {
        get(cible, prop) {
          if (Object.hasOwn(enveloppe, prop)) return enveloppe[prop as keyof Adaptateur]
          const valeur = Reflect.get(cible, prop, cible)
          return typeof valeur === 'function' ? valeur.bind(cible) : valeur
        },
      })
    },
  })
}

/** Ouvre la base. `url` : « file:/chemin/app.db » (ou « file::memory: » en test). */
export async function ouvrirBase(url: string): Promise<Db> {
  const adapter = serialiserAdaptateur(new PrismaBetterSqlite3({ url, timeout: 5000 }))
  const db = new PrismaClient({ adapter })
  // WAL : lectures concurrentes pendant une écriture (persistant dans le fichier).
  if (!url.includes(':memory:')) await db.$queryRawUnsafe('PRAGMA journal_mode = WAL')
  return db
}

/** Vrai si l'erreur est une violation de contrainte d'unicité (P2002). */
export function estConflitUnicite(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: unknown }).code === 'P2002'
}
