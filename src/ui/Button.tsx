import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { LoaderCircle } from 'lucide-react'
import { cx } from './cx'

export type VarianteBouton = 'principal' | 'secondaire' | 'fantome' | 'danger'

const VARIANTES: Record<VarianteBouton, string> = {
  principal: 'bg-crimson text-white hover:bg-crimson-light',
  secondaire: 'border border-white/10 bg-white/[0.03] text-white/85 hover:bg-white/[0.07]',
  fantome: 'text-white/70 hover:bg-white/[0.06] hover:text-white',
  danger: 'border border-red-500/30 bg-red-500/10 text-red-200 hover:bg-red-500/20',
}

const TAILLES = {
  md: 'h-10 px-4 text-sm gap-2 rounded-lg',
  sm: 'h-8 px-3 text-[13px] gap-1.5 rounded-md',
  icone: 'h-8 w-8 justify-center rounded-md',
} as const

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: VarianteBouton
  taille?: keyof typeof TAILLES
  icone?: ReactNode
  chargement?: boolean
}

/** Bouton de l'administration, aux couleurs du site. */
export function Button({
  variante = 'principal',
  taille = 'md',
  icone,
  chargement,
  disabled,
  type = 'button',
  className,
  children,
  ...reste
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || chargement}
      aria-busy={chargement || undefined}
      className={cx(
        'inline-flex shrink-0 items-center font-dm font-semibold tracking-wide whitespace-nowrap transition-colors duration-150',
        'disabled:cursor-not-allowed disabled:opacity-40',
        VARIANTES[variante],
        TAILLES[taille],
        className,
      )}
      {...reste}
    >
      {chargement ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden /> : icone}
      {children}
    </button>
  )
}
