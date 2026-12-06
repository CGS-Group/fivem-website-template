// Libellés du journal d'activité (cf. server/audit.ts).

export interface LigneJournal {
  id: string
  action: string
  entityType: string
  entityId: string
  entityName: string | null
  actorLabel: string | null
  details: Record<string, unknown> | null
  createdAt: string
  user: { id: string; displayName: string; image: string | null } | null
}

export const LIBELLES_ACTIONS: Record<string, string> = {
  CREATED: 'a créé',
  UPDATED: 'a modifié',
  PUBLISHED: 'a publié',
  DELETED: 'a supprimé',
  RESTORED: 'a restauré',
  ROLE_CHANGED: 'a changé le rôle de',
}

export const LIBELLES_ENTITES: Record<string, string> = {
  USER: 'Compte',
  SETTINGS: 'Réglages',
  CONTENT: 'Contenu',
  MEDIA: 'Média',
  REGULATION_CATEGORY: 'Catégorie du règlement',
  REGULATION_PAGE: 'Page du règlement',
}
