// Journal d'activité : chaque écriture de l'administration y laisse une
// trace. N'interrompt jamais la requête en cas d'échec.
import type { Db } from './db.ts'
import { log } from './log.ts'

export type ActionJournal = 'CREATED' | 'UPDATED' | 'PUBLISHED' | 'DELETED' | 'RESTORED' | 'ROLE_CHANGED'
export type EntiteJournal = 'USER' | 'SETTINGS' | 'CONTENT' | 'MEDIA' | 'REGULATION_CATEGORY' | 'REGULATION_PAGE'

export interface EntreeJournal {
  action: ActionJournal
  entityType: EntiteJournal
  entityId: string
  entityName?: string | null
  /** Auteur connecté, ou à défaut une étiquette (« system », « setup »). */
  userId?: string | null
  actorLabel?: string | null
  details?: Record<string, unknown>
}

export async function journaliser(db: Db, entree: EntreeJournal): Promise<void> {
  try {
    await db.activityLog.create({
      data: {
        action: entree.action,
        entityType: entree.entityType,
        entityId: entree.entityId,
        entityName: entree.entityName ?? null,
        userId: entree.userId ?? null,
        actorLabel: entree.actorLabel ?? null,
        details: (entree.details as object | undefined) ?? undefined,
      },
    })
  } catch (err) {
    log.error('Journal d\'activité : écriture impossible', err)
  }
}
