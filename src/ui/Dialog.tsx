// Fenêtre modale accessible sur l'élément <dialog> natif : piège du focus,
// Échap, retour du focus et fond inerte fournis par le navigateur.
import { useEffect, useId, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { cx } from './cx'

export interface DialogProps {
  open: boolean
  onClose: () => void
  titre: ReactNode
  description?: ReactNode
  children?: ReactNode
  /** Boutons du pied de fenêtre. */
  pied?: ReactNode
  taille?: 'sm' | 'md' | 'lg' | 'xl'
}

const LARGEURS = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-5xl' }

export function Dialog({ open, onClose, titre, description, children, pied, taille = 'md' }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      aria-labelledby={`${id}-titre`}
      aria-describedby={description ? `${id}-desc` : undefined}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        // Clic sur le fond (hors de la boîte) : fermeture.
        if (e.target === ref.current) onClose()
      }}
      className={cx(
        'm-auto w-[calc(100%-2rem)] rounded-xl border border-white/10 bg-dark-card p-0 text-white shadow-2xl backdrop:bg-black/70 backdrop:backdrop-blur-sm',
        LARGEURS[taille],
      )}
    >
      {open ? (
        <div className="flex max-h-[85vh] flex-col font-dm">
          <header className="flex items-start justify-between gap-4 border-b border-white/[0.06] px-5 py-4">
            <div>
              <h2 id={`${id}-titre`} className="text-base font-semibold">
                {titre}
              </h2>
              {description ? (
                <p id={`${id}-desc`} className="mt-1 text-[13px] text-white/50">
                  {description}
                </p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer"
              className="rounded-md p-1 text-white/50 hover:bg-white/[0.06] hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          </header>
          <div className="overflow-y-auto px-5 py-4 text-sm text-white/75">{children}</div>
          {pied ? <footer className="flex flex-wrap justify-end gap-2 border-t border-white/[0.06] px-5 py-3">{pied}</footer> : null}
        </div>
      ) : null}
    </dialog>
  )
}
