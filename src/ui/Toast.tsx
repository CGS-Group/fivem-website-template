// Notifications éphémères, annoncées aux lecteurs d'écran (aria-live).
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
// domMax : l'animation `layout` (réorganisation de la pile) en a besoin ; ces
// fonctions ne sont chargées qu'avec l'administration.
import { AnimatePresence, LazyMotion, domMax, m } from 'motion/react'
import { CircleAlert, CircleCheck, Info, X } from 'lucide-react'
import { cx } from './cx'

type Ton = 'info' | 'succes' | 'erreur'
interface Toast {
  id: number
  ton: Ton
  message: ReactNode
}

const Contexte = createContext<((message: ReactNode, ton?: Ton) => void) | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const suivant = useRef(1)
  const fermer = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), [])
  const afficher = useCallback(
    (message: ReactNode, ton: Ton = 'info') => {
      const id = suivant.current++
      setToasts((t) => [...t.slice(-3), { id, ton, message }])
      setTimeout(() => fermer(id), ton === 'erreur' ? 7000 : 4000)
    },
    [fermer],
  )
  const valeur = useMemo(() => afficher, [afficher])
  return (
    <Contexte value={valeur}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-[min(24rem,calc(100%-2rem))] flex-col gap-2">
        <LazyMotion features={domMax}>
          <AnimatePresence initial={false}>
            {toasts.map((t) => {
              const Icone = t.ton === 'succes' ? CircleCheck : t.ton === 'erreur' ? CircleAlert : Info
              return (
                <m.div
                  key={t.id}
                  layout
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, x: 24 }}
                  transition={{ duration: 0.18 }}
                  role={t.ton === 'erreur' ? 'alert' : 'status'}
                  className="pointer-events-auto flex items-start gap-3 rounded-lg border border-white/10 bg-[#1b1b20] px-4 py-3 font-dm text-sm text-white/85 shadow-xl"
                >
                  <Icone
                    className={cx('mt-0.5 h-4 w-4 shrink-0', t.ton === 'succes' ? 'text-green-400' : t.ton === 'erreur' ? 'text-red-400' : 'text-white/50')}
                    aria-hidden
                  />
                  <div className="min-w-0 flex-1">{t.message}</div>
                  <button type="button" onClick={() => fermer(t.id)} aria-label="Fermer la notification" className="text-white/40 hover:text-white">
                    <X className="h-4 w-4" aria-hidden />
                  </button>
                </m.div>
              )
            })}
          </AnimatePresence>
        </LazyMotion>
      </div>
    </Contexte>
  )
}

export function useToast() {
  const t = useContext(Contexte)
  if (!t) throw new Error('ToastProvider absent')
  return t
}
