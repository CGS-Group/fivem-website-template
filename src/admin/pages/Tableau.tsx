// Tableau de bord : raccourcis, brouillons en attente, dernières modifications.
import { Link } from 'react-router'
import { FilePen, Images, ScrollText, Settings, Sparkles, UsersRound } from 'lucide-react'
import { Badge, Card, EmptyState } from '../../ui'
import { EnTetePage, dateCourte } from '../Layout'
import { useDonnees } from '../api'
import { ICONES_SECTIONS, aLeRole, cheminEdition } from '../navigation'
import type { UtilisateurVue } from '../types'
import type { CleContenu } from '../../content/schemas'
import { LIBELLES_ACTIONS, LIBELLES_ENTITES, type LigneJournal } from '../libelles'

interface EtatSections {
  sections: {
    cle: CleContenu
    libelle: string
    brouillon: boolean
    brouillonLe: string | null
    brouillonPar: { nom: string } | null
    publieLe: string | null
    publiePar: { nom: string } | null
  }[]
}

export default function Tableau({ user }: { user: UtilisateurVue }) {
  const admin = aLeRole(user.role, 'ADMIN')
  const { data } = useDonnees<EtatSections>('/api/admin/contenu')
  const journal = useDonnees<LigneJournal[]>(admin ? '/api/admin/activity?limit=8' : null)
  const sections = data?.sections ?? []
  const brouillons = sections.filter((s) => s.brouillon)
  const recentes = sections
    .flatMap((s) => [
      s.publieLe ? { s, date: s.publieLe, quoi: 'Publié', qui: s.publiePar?.nom } : null,
      s.brouillonLe ? { s, date: s.brouillonLe, quoi: 'Brouillon', qui: s.brouillonPar?.nom } : null,
    ])
    .filter((x) => x !== null)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 8)

  const raccourcis = [
    { href: '/admin/contenu/hero', label: "Bandeau d'accueil", description: 'Titre, image et boutons', icone: Sparkles, visible: true },
    { href: '/admin/reglages', label: 'Réglages', description: 'Nom, Discord, réseaux, SEO', icone: Settings, visible: admin },
    { href: '/admin/reglement', label: 'Règlement', description: 'Catégories et pages', icone: ScrollText, visible: true },
    { href: '/admin/medias', label: 'Médias', description: 'Images envoyées', icone: Images, visible: true },
    { href: '/admin/utilisateurs', label: 'Utilisateurs', description: 'Rôles des comptes', icone: UsersRound, visible: admin },
  ].filter((r) => r.visible)

  return (
    <>
      <EnTetePage titre={`Bonjour ${user.name}`} description="Modifiez le contenu du site : chaque section a un aperçu, un brouillon et un historique des versions publiées." />
      <ul className="mb-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {raccourcis.map((r) => (
          <li key={r.href}>
            <Link to={r.href} className="group flex h-full items-start gap-3 rounded-xl border border-white/[0.08] bg-dark-card p-4 transition-colors hover:border-crimson/50">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-crimson/15 text-gold-light">
                <r.icone className="h-4.5 w-4.5" aria-hidden />
              </span>
              <span>
                <span className="block text-sm font-semibold text-white">{r.label}</span>
                <span className="block text-xs text-white/45">{r.description}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card titre="Brouillons en attente" description="Enregistrés mais pas encore publiés sur le site." plein>
          {brouillons.length ? (
            <ul className="divide-y divide-white/[0.05]">
              {brouillons.map((s) => (
                <LigneSection key={s.cle} cle={s.cle} libelle={s.libelle} detail={`${s.brouillonPar?.nom ?? '—'} · ${dateCourte(s.brouillonLe)}`} badge={<Badge ton="alerte">Brouillon</Badge>} />
              ))}
            </ul>
          ) : (
            <EmptyState icone={<FilePen className="h-5 w-5" />} titre="Aucun brouillon" description="Tout le contenu enregistré est publié." />
          )}
        </Card>

        <Card titre="Dernières modifications" plein>
          {recentes.length ? (
            <ul className="divide-y divide-white/[0.05]">
              {recentes.map((r) => (
                <LigneSection
                  key={`${r.s.cle}-${r.quoi}`}
                  cle={r.s.cle}
                  libelle={r.s.libelle}
                  detail={`${r.qui ?? '—'} · ${dateCourte(r.date)}`}
                  badge={<Badge ton={r.quoi === 'Publié' ? 'succes' : 'alerte'}>{r.quoi}</Badge>}
                />
              ))}
            </ul>
          ) : (
            <EmptyState titre="Contenu d'origine" description="Rien n'a encore été modifié : le site affiche son contenu par défaut." />
          )}
        </Card>

        {admin ? (
          <Card titre="Activité récente" actions={<Link to="/admin/journal" className="text-[13px] text-gold-light hover:underline">Tout le journal</Link>} plein className="xl:col-span-2">
            {journal.data?.length ? (
              <ul className="divide-y divide-white/[0.05]">
                {journal.data.map((l) => (
                  <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
                    <span className="text-white/80">
                      <strong className="font-medium text-white">{l.user?.displayName ?? 'Système'}</strong> · {LIBELLES_ACTIONS[l.action] ?? l.action}{' '}
                      {LIBELLES_ENTITES[l.entityType]?.toLowerCase() ?? l.entityType} {l.entityName ? `« ${l.entityName} »` : ''}
                    </span>
                    <span className="text-xs text-white/40">{dateCourte(l.createdAt)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState titre="Aucune activité" />
            )}
          </Card>
        ) : null}
      </div>
    </>
  )
}

function LigneSection({ cle, libelle, detail, badge }: { cle: CleContenu; libelle: string; detail: string; badge: React.ReactNode }) {
  const Icone = ICONES_SECTIONS[cle]
  return (
    <li>
      <Link to={cheminEdition(cle)} className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-white/[0.03]">
        <Icone className="h-4 w-4 shrink-0 text-white/35" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm text-white">{libelle}</span>
          <span className="block text-xs text-white/40">{detail}</span>
        </span>
        {badge}
      </Link>
    </li>
  )
}
