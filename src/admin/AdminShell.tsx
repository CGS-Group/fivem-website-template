import type { ReactNode } from 'react'
import logo from '@assets/logosf.png'

/** Mise en page sobre de l'administration, dans le style du site. */
export default function AdminShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-dark-bg text-white flex items-center justify-center px-6 py-20">
      <>
        <title>{`${title} — Administration`}</title>
        <meta name="robots" content="noindex, nofollow" />
      </>
      <div className="w-full max-w-xl">
        <div className="flex items-center gap-3 mb-8">
          <img src={logo} alt="" className="h-8 w-auto" />
          <span className="font-bebas text-2xl tracking-wide text-white/90">{title}</span>
        </div>
        <div className="rounded-2xl border border-white/10 bg-white/5 p-6 space-y-8 font-dm text-sm text-white/70">
          {children}
        </div>
      </div>
    </div>
  )
}

export function Avatar({ name, image, taille = 'md' }: { name: string; image: string | null; taille?: 'sm' | 'md' }) {
  const dim = taille === 'sm' ? 'h-8 w-8 text-xs' : 'h-12 w-12'
  return image ? (
    <img src={image} alt="" className={`${dim} shrink-0 rounded-full`} referrerPolicy="no-referrer" />
  ) : (
    <span className={`flex ${dim} shrink-0 items-center justify-center rounded-full bg-white/10 font-semibold text-white`}>
      {name.slice(0, 1).toUpperCase()}
    </span>
  )
}

export const LIBELLES_ROLES = {
  OWNER: 'Propriétaire',
  ADMIN: 'Administrateur',
  EDITOR: 'Éditeur',
  USER: 'Utilisateur',
} as const
