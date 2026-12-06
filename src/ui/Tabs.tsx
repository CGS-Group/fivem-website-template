// Onglets (motif ARIA « tabs ») : flèches gauche/droite, Début, Fin.
import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { cx } from './cx'

export interface Onglet {
  id: string
  label: ReactNode
}

export function Tabs({
  onglets,
  actif,
  onChange,
  label,
  className,
}: {
  onglets: readonly Onglet[]
  actif: string
  onChange: (id: string) => void
  label: string
  className?: string
}) {
  const base = useId()
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const clavier = (e: KeyboardEvent, i: number) => {
    const n = onglets.length
    const cible = { ArrowRight: (i + 1) % n, ArrowLeft: (i - 1 + n) % n, Home: 0, End: n - 1 }[e.key]
    if (cible === undefined) return
    e.preventDefault()
    onChange(onglets[cible].id)
    refs.current[cible]?.focus()
  }
  return (
    <div role="tablist" aria-label={label} className={cx('inline-flex rounded-lg border border-white/10 bg-black/30 p-0.5', className)}>
      {onglets.map((o, i) => {
        const selectionne = o.id === actif
        return (
          <button
            key={o.id}
            ref={(el) => {
              refs.current[i] = el
            }}
            type="button"
            role="tab"
            id={`${base}-${o.id}`}
            aria-selected={selectionne}
            tabIndex={selectionne ? 0 : -1}
            onClick={() => onChange(o.id)}
            onKeyDown={(e) => clavier(e, i)}
            className={cx(
              'inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-[13px] font-medium transition-colors',
              selectionne ? 'bg-white/10 text-white' : 'text-white/50 hover:text-white/80',
            )}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

/** Panneau affiché par l'onglet actif. */
export function PanneauOnglet({ children, label, className }: { children: ReactNode; label: string; className?: string }) {
  return (
    <div role="tabpanel" aria-label={label} className={className}>
      {children}
    </div>
  )
}
