// Champs de formulaire : libellé, aide et erreur reliés au contrôle
// (aria-describedby, aria-invalid). Contrôles natifs, stylés comme le site.
import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { ChevronDown } from 'lucide-react'
import { cx } from './cx'

export interface ChampProps {
  label: ReactNode
  aide?: ReactNode
  erreur?: string | null
  /** Contrôle à afficher, qui reçoit l'id et les attributs d'accessibilité. */
  children: (attrs: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: true }) => ReactNode
  className?: string
  /** Élément à droite du libellé (compteur, bouton). */
  extra?: ReactNode
}

export function Field({ label, aide, erreur, children, className, extra }: ChampProps) {
  const id = useId()
  const idAide = aide ? `${id}-aide` : undefined
  const idErreur = erreur ? `${id}-erreur` : undefined
  const decrit = [idAide, idErreur].filter(Boolean).join(' ') || undefined
  return (
    <div className={cx('space-y-1.5', className)}>
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-[13px] font-medium text-white/80">
          {label}
        </label>
        {extra}
      </div>
      {children({ id, 'aria-describedby': decrit, 'aria-invalid': erreur ? true : undefined })}
      {aide ? (
        <p id={idAide} className="text-xs text-white/40">
          {aide}
        </p>
      ) : null}
      {erreur ? (
        <p id={idErreur} className="text-xs text-red-300">
          {erreur}
        </p>
      ) : null}
    </div>
  )
}

const CONTROLE =
  'w-full rounded-lg border border-white/10 bg-black/30 px-3 text-sm text-white placeholder:text-white/25 ' +
  'transition-colors hover:border-white/20 focus:border-crimson-light/70 focus:outline-none ' +
  'aria-[invalid=true]:border-red-400/60 disabled:opacity-50'

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cx(CONTROLE, 'h-10', className)} {...props} />
}

export function Textarea({ className, rows = 3, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea rows={rows} className={cx(CONTROLE, 'resize-y py-2 leading-relaxed', className)} {...props} />
}

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className={cx('relative', className)}>
      <select className={cx(CONTROLE, 'h-10 appearance-none pr-9 [&>option]:bg-dark-card')} {...props}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-white/40" aria-hidden />
    </div>
  )
}

export interface SwitchProps {
  checked: boolean
  onChange: (valeur: boolean) => void
  label: ReactNode
  description?: ReactNode
  disabled?: boolean
}

/** Interrupteur (role="switch") avec son libellé cliquable. */
export function Switch({ checked, onChange, label, description, disabled }: SwitchProps) {
  const id = useId()
  return (
    <div className="flex items-start gap-3">
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cx(
          'relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors disabled:opacity-40',
          checked ? 'bg-crimson' : 'bg-white/15',
        )}
      >
        <span
          className={cx('inline-block h-4 w-4 rounded-full bg-white shadow transition-transform', checked ? 'translate-x-4.5' : 'translate-x-0.5')}
        />
      </button>
      <label htmlFor={id} className="cursor-pointer select-none">
        <span className="block text-sm text-white/85">{label}</span>
        {description ? <span className="block text-xs text-white/40">{description}</span> : null}
      </label>
    </div>
  )
}
