// Comptes et rôles. Rôle effectif = le plus haut entre le rôle calculé
// (ADMIN_DISCORD_IDS, rôles du serveur Discord) et le rôle donné ici.
import { useState } from 'react'
import { UsersRound } from 'lucide-react'
import { Alert, Badge, Card, Cell, EmptyState, Select, Table, useToast } from '../../ui'
import { Avatar, LIBELLES_ROLES } from '../AdminShell'
import { EnTetePage, dateCourte } from '../Layout'
import { requete, useDonnees } from '../api'
import type { Role, UtilisateurVue } from '../types'

interface Compte {
  id: string
  nom: string
  image: string | null
  discordId: string | null
  role: Role
  roleManuel: Exclude<Role, 'USER'> | null
  roleCalcule: Role | null
  derniereConnexion: string | null
  creeLe: string
}

const SENSIBLES: (Role | null)[] = ['ADMIN', 'OWNER']

export default function Utilisateurs({ user }: { user: UtilisateurVue }) {
  const toast = useToast()
  const { data, erreur, chargement } = useDonnees<{ sourcesConfigurees: boolean; utilisateurs: Compte[] }>('/api/admin/utilisateurs')
  const [modifs, setModifs] = useState<Record<string, Compte>>({})
  const [envoi, setEnvoi] = useState<string | null>(null)
  const owner = user.role === 'OWNER'

  const changer = async (c: Compte, valeur: string) => {
    setEnvoi(c.id)
    const r = await requete<Compte & { avertissement?: string }>('PATCH', `/api/admin/utilisateurs/${c.id}/role`, { role: valeur || null })
    setEnvoi(null)
    if (!r.ok || !r.data) return toast(r.erreur ?? 'Changement impossible', 'erreur')
    setModifs((m) => ({ ...m, [c.id]: r.data! }))
    toast(`${c.nom} : ${LIBELLES_ROLES[r.data.role]}.`, 'succes')
    // Rôle venu du serveur Discord : effet immédiat, mais pas durable.
    if (r.data.avertissement) toast(r.data.avertissement, 'info')
  }

  return (
    <>
      <EnTetePage titre="Utilisateurs" description="Comptes Discord connectés au moins une fois. Donnez un rôle à la main ; les rôles venant de Discord s'appliquent à chaque connexion." />
      {data && !data.sourcesConfigurees ? (
        <div className="mb-4">
          <Alert>Aucune attribution automatique (ADMIN_DISCORD_IDS ou rôles Discord) : le rôle donné ici est le rôle du compte.</Alert>
        </div>
      ) : null}
      <Card
        plein
        titre="Comptes"
        description={owner ? 'Seul un propriétaire nomme ou retire un administrateur. Le dernier propriétaire ne peut pas être retiré.' : 'Vous pouvez nommer ou retirer des éditeurs. Les administrateurs et propriétaires sont gérés par un propriétaire.'}
      >
        {erreur ? (
          <div className="p-5">
            <Alert ton="erreur">{erreur}</Alert>
          </div>
        ) : chargement && !data ? (
          <p className="p-5 text-sm text-white/40">Chargement…</p>
        ) : !data?.utilisateurs.length ? (
          <EmptyState icone={<UsersRound className="h-5 w-5" />} titre="Aucun compte" />
        ) : (
          <Table label="Comptes" entetes={['Compte', 'Rôle', 'Venant de Discord', 'Rôle donné ici', 'Dernière connexion']}>
            {data.utilisateurs.map((brut) => {
              const c = modifs[brut.id] ?? brut
              const verrouille = !owner && (SENSIBLES.includes(c.role) || SENSIBLES.includes(c.roleManuel))
              return (
                <tr key={c.id}>
                  <Cell>
                    <span className="flex items-center gap-3">
                      <Avatar name={c.nom} image={c.image} taille="sm" />
                      <span className="min-w-0">
                        <span className="block truncate text-white">
                          {c.nom} {c.id === user.id ? <span className="text-xs text-white/40">(vous)</span> : null}
                        </span>
                        <span className="block font-mono text-[11px] text-white/35">{c.discordId ?? '—'}</span>
                      </span>
                    </span>
                  </Cell>
                  <Cell>
                    <Badge ton={c.role === 'USER' ? 'neutre' : 'accent'}>{LIBELLES_ROLES[c.role]}</Badge>
                  </Cell>
                  <Cell className="text-white/50">{c.roleCalcule ? LIBELLES_ROLES[c.roleCalcule] : '—'}</Cell>
                  <Cell>
                    <Select
                      aria-label={`Rôle donné à ${c.nom}`}
                      value={c.roleManuel ?? ''}
                      disabled={verrouille || envoi === c.id}
                      onChange={(e) => void changer(c, e.target.value)}
                      className="w-44"
                    >
                      <option value="">Aucun</option>
                      <option value="EDITOR">{LIBELLES_ROLES.EDITOR}</option>
                      {owner || c.roleManuel === 'ADMIN' ? <option value="ADMIN">{LIBELLES_ROLES.ADMIN}</option> : null}
                      {owner || c.roleManuel === 'OWNER' ? <option value="OWNER">{LIBELLES_ROLES.OWNER}</option> : null}
                    </Select>
                  </Cell>
                  <Cell className="whitespace-nowrap text-white/50">{dateCourte(c.derniereConnexion)}</Cell>
                </tr>
              )
            })}
          </Table>
        )}
      </Card>
    </>
  )
}
