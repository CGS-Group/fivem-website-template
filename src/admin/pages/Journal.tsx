// Journal d'activité : qui a modifié quoi, filtrable par type d'élément.
import { useState } from 'react'
import { ScrollText } from 'lucide-react'
import { Alert, Card, Cell, EmptyState, Field, Select, Table } from '../../ui'
import { Avatar } from '../AdminShell'
import { EnTetePage, dateCourte } from '../Layout'
import { useDonnees } from '../api'
import { LIBELLES_ACTIONS, LIBELLES_ENTITES, type LigneJournal } from '../libelles'

export default function Journal() {
  const [type, setType] = useState('')
  const { data, erreur, chargement } = useDonnees<LigneJournal[]>(`/api/admin/activity?limit=200${type ? `&entityType=${type}` : ''}`)
  return (
    <>
      <EnTetePage titre="Journal d'activité" description="Chaque écriture de l'administration est enregistrée : contenu, règlement, médias, rôles." />
      <Card
        plein
        titre="Dernières actions"
        actions={
          <Field label={<span className="sr-only">Type d'élément</span>} className="w-56">
            {(a) => (
              <Select {...a} value={type} onChange={(e) => setType(e.target.value)}>
                <option value="">Tous les éléments</option>
                {Object.entries(LIBELLES_ENTITES).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        }
      >
        {erreur ? (
          <div className="p-5">
            <Alert ton="erreur">{erreur}</Alert>
          </div>
        ) : chargement && !data ? (
          <p className="p-5 text-sm text-white/40">Chargement…</p>
        ) : !data?.length ? (
          <EmptyState icone={<ScrollText className="h-5 w-5" />} titre="Aucune action" description="Rien n'a encore été modifié." />
        ) : (
          <Table label="Journal d'activité" entetes={['Date', 'Compte', 'Action', 'Élément']}>
            {data.map((l) => (
              <tr key={l.id}>
                <Cell className="whitespace-nowrap text-white/50">{dateCourte(l.createdAt)}</Cell>
                <Cell>
                  <span className="flex items-center gap-2">
                    {l.user ? <Avatar name={l.user.displayName} image={l.user.image} taille="sm" /> : null}
                    <span className="truncate">{l.user?.displayName ?? l.actorLabel ?? 'Système'}</span>
                  </span>
                </Cell>
                <Cell>{LIBELLES_ACTIONS[l.action] ?? l.action}</Cell>
                <Cell>
                  <span className="text-white/45">{LIBELLES_ENTITES[l.entityType] ?? l.entityType}</span>
                  {l.entityName ? <span className="text-white"> · {l.entityName}</span> : null}
                </Cell>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  )
}
