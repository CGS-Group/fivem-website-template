// Mise en page de l'administration : navigation latérale (repliée en tiroir
// sur mobile), en-tête de page, compte connecté.
import { useEffect, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { ExternalLink, LogOut, Menu, X } from 'lucide-react'
import logo from '@assets/logosf.png'
import { useReglages } from '../content/contexte'
import { Button, cx } from '../ui'
import { Avatar, LIBELLES_ROLES } from './AdminShell'
import { deconnexion } from './api'
import { NAVIGATION, aLeRole } from './navigation'
import type { UtilisateurVue } from './types'

export function Layout({ user, children }: { user: UtilisateurVue; children: ReactNode }) {
  const [ouvert, setOuvert] = useState(false)
  const { pathname } = useLocation()
  const reglages = useReglages()

  useEffect(() => setOuvert(false), [pathname])
  useEffect(() => {
    if (!ouvert) return
    const echap = (e: KeyboardEvent) => e.key === 'Escape' && setOuvert(false)
    window.addEventListener('keydown', echap)
    return () => window.removeEventListener('keydown', echap)
  }, [ouvert])

  const nav = (
    <nav aria-label="Administration" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
      {NAVIGATION.map((g) => {
        const liens = g.liens.filter((l) => aLeRole(user.role, l.role))
        if (!liens.length) return null
        return (
          <div key={g.titre}>
            <p className="px-3 pb-1.5 text-[11px] font-semibold tracking-[0.12em] text-white/30 uppercase">{g.titre}</p>
            <ul className="space-y-0.5">
              {liens.map((l) => {
                const actif = l.href === '/admin' ? pathname === '/admin' || pathname === '/admin/' : pathname.startsWith(l.href)
                return (
                  <li key={l.href}>
                    <Link
                      to={l.href}
                      aria-current={actif ? 'page' : undefined}
                      className={cx(
                        'flex items-center gap-2.5 rounded-md px-3 py-1.5 text-[13px] transition-colors lg:py-1',
                        actif ? 'bg-crimson/15 font-medium text-white' : 'text-white/60 hover:bg-white/[0.05] hover:text-white',
                      )}
                    >
                      <l.icone className={cx('h-4 w-4 shrink-0', actif ? 'text-gold-light' : 'text-white/35')} aria-hidden />
                      <span className="truncate">{l.label}</span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
        )
      })}
    </nav>
  )

  const compte = (
    <div className="flex items-center gap-2 border-t border-white/[0.06] px-4 py-3">
      <Avatar name={user.name} image={user.image} taille="sm" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-medium text-white">{user.name}</p>
        <p className="text-xs text-white/40">{LIBELLES_ROLES[user.role]}</p>
      </div>
      <a
        href="/"
        target="_blank"
        rel="noopener"
        aria-label="Voir le site (nouvel onglet)"
        title="Voir le site"
        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-white/60 hover:bg-white/[0.06] hover:text-white"
      >
        <ExternalLink className="h-4 w-4" aria-hidden />
      </a>
      <Button taille="icone" variante="fantome" aria-label="Se déconnecter" title="Se déconnecter" onClick={() => void deconnexion()} icone={<LogOut className="h-4 w-4" aria-hidden />} />
    </div>
  )

  const marque = (
    <Link to="/admin" className="flex items-center gap-2.5 px-5">
      <img src={logo} alt="" className="h-7 w-auto" />
      <span className="min-w-0">
        <span className="block truncate font-bebas text-xl leading-none tracking-wide text-white">{reglages.nom}</span>
        <span className="block text-[11px] text-white/40">Administration</span>
      </span>
    </Link>
  )

  return (
    <div className="min-h-screen bg-dark-bg font-dm text-white">
      <title>{`Administration — ${reglages.nom}`}</title>
      <meta name="robots" content="noindex, nofollow" />

      {/* Bureau : navigation fixe. */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-white/[0.06] bg-[#0e0e10] lg:flex">
        <div className="flex h-16 items-center border-b border-white/[0.06]">{marque}</div>
        {nav}
        {compte}
      </aside>

      {/* Mobile : barre du haut et tiroir. */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-white/[0.06] bg-[#0e0e10]/95 pr-3 backdrop-blur lg:hidden">
        {marque}
        <Button
          taille="icone"
          variante="fantome"
          aria-label={ouvert ? 'Fermer le menu' : 'Ouvrir le menu'}
          aria-expanded={ouvert}
          aria-controls="menu-admin"
          onClick={() => setOuvert(!ouvert)}
          icone={ouvert ? <X className="h-5 w-5" aria-hidden /> : <Menu className="h-5 w-5" aria-hidden />}
        />
      </header>
      {ouvert ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button type="button" aria-label="Fermer le menu" className="absolute inset-0 bg-black/60" onClick={() => setOuvert(false)} />
          <div id="menu-admin" className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col border-r border-white/[0.06] bg-[#0e0e10]">
            <div className="flex h-14 items-center border-b border-white/[0.06]">{marque}</div>
            {nav}
            {compte}
          </div>
        </div>
      ) : null}

      <main id="contenu" className="lg:pl-64">
        <div className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</div>
      </main>
    </div>
  )
}

export function EnTetePage({ titre, description, actions, retour }: { titre: ReactNode; description?: ReactNode; actions?: ReactNode; retour?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {retour}
        <h1 className="font-bebas text-3xl leading-tight tracking-wide text-white sm:text-4xl">{titre}</h1>
        {description ? <p className="mt-1 max-w-2xl text-sm text-white/50">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  )
}

/** Date courte en français (« 6 déc. 2026, 14:05 »). */
export function dateCourte(d: string | Date | null | undefined): string {
  if (!d) return '—'
  return new Date(d).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })
}
