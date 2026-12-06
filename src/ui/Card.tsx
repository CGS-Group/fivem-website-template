import type { ReactNode } from 'react'
import { cx } from './cx'

export interface CardProps {
  titre?: ReactNode
  description?: ReactNode
  actions?: ReactNode
  children?: ReactNode
  className?: string
  /** Sans marge intérieure (tableaux, listes bord à bord). */
  plein?: boolean
}

export function Card({ titre, description, actions, children, className, plein }: CardProps) {
  return (
    <section className={cx('rounded-xl border border-white/[0.08] bg-dark-card', className)}>
      {titre || actions ? (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.06] px-5 py-4">
          <div className="min-w-0">
            {titre ? <h2 className="text-[15px] font-semibold text-white">{titre}</h2> : null}
            {description ? <p className="mt-0.5 text-[13px] text-white/45">{description}</p> : null}
          </div>
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </header>
      ) : null}
      <div className={plein ? undefined : 'p-5'}>{children}</div>
    </section>
  )
}

export function Badge({ children, ton = 'neutre' }: { children: ReactNode; ton?: 'neutre' | 'accent' | 'succes' | 'alerte' }) {
  const style = {
    neutre: 'bg-white/[0.06] text-white/60',
    accent: 'bg-crimson/20 text-gold-light',
    succes: 'bg-green-500/15 text-green-300',
    alerte: 'bg-amber-500/15 text-amber-200',
  }[ton]
  return <span className={cx('inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold tracking-wide', style)}>{children}</span>
}

/** Message dans la page (information, erreur, succès). */
export function Alert({ children, ton = 'info' }: { children: ReactNode; ton?: 'info' | 'erreur' | 'succes' }) {
  const style =
    ton === 'erreur'
      ? 'border-red-400/40 bg-red-500/10 text-red-100'
      : ton === 'succes'
        ? 'border-green-400/40 bg-green-500/10 text-green-50'
        : 'border-white/10 bg-white/[0.04] text-white/70'
  return (
    <div role={ton === 'erreur' ? 'alert' : undefined} className={cx('rounded-lg border px-4 py-3 text-sm', style)}>
      {children}
    </div>
  )
}
