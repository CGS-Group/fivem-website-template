// Édition d'une liste : ajout, suppression, réordonnancement par boutons
// ↑ ↓ ou au clavier (Alt + flèche haut/bas sur l'en-tête d'un élément).
// Chaque élément se replie ; le focus suit l'élément déplacé.
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, ChevronRight, Plus, Trash2 } from 'lucide-react'
import { Button } from './Button'
import { cx } from './cx'

export interface ListEditorProps<T> {
  elements: readonly T[]
  onChange: (elements: T[]) => void
  /** Formulaire d'un élément. */
  rendu: (element: T, maj: (nouveau: T) => void, index: number) => ReactNode
  /** Titre affiché dans l'en-tête replié. */
  titre: (element: T, index: number) => string
  nouveau: () => T
  libelleElement?: string
  min?: number
  max?: number
}

export function ListEditor<T>({ elements, onChange, rendu, titre, nouveau, libelleElement = 'Élément', min = 0, max = 50 }: ListEditorProps<T>) {
  // Clés stables pour React (les éléments n'ont pas d'identifiant).
  const cles = useRef<number[]>([])
  const prochaine = useRef(0)
  while (cles.current.length < elements.length) cles.current.push(prochaine.current++)
  if (cles.current.length > elements.length) cles.current.length = elements.length

  const [ouverts, setOuverts] = useState<Set<number>>(new Set())
  const entetes = useRef(new Map<number, HTMLButtonElement>())
  const focusApres = useRef<number | null>(null)

  useEffect(() => {
    if (focusApres.current !== null) {
      entetes.current.get(focusApres.current)?.focus()
      focusApres.current = null
    }
  })

  const deplacer = (i: number, sens: -1 | 1) => {
    const j = i + sens
    if (j < 0 || j >= elements.length) return
    const copie = [...elements]
    ;[copie[i], copie[j]] = [copie[j], copie[i]]
    const k = cles.current
    ;[k[i], k[j]] = [k[j], k[i]]
    focusApres.current = k[j]
    onChange(copie)
  }

  const supprimer = (i: number) => {
    cles.current.splice(i, 1)
    onChange(elements.filter((_, x) => x !== i))
  }

  const ajouter = () => {
    const cle = prochaine.current++
    cles.current.push(cle)
    setOuverts((o) => new Set(o).add(cle))
    focusApres.current = cle
    onChange([...elements, nouveau()])
  }

  const clavier = (e: KeyboardEvent, i: number) => {
    if (!e.altKey) return
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      deplacer(i, -1)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      deplacer(i, 1)
    }
  }

  return (
    <div className="space-y-2">
      <ol className="space-y-2">
        {elements.map((el, i) => {
          const cle = cles.current[i]
          const ouvert = ouverts.has(cle)
          const nom = titre(el, i) || `${libelleElement} ${i + 1}`
          return (
            <li key={cle} className="rounded-lg border border-white/[0.08] bg-black/20">
              <div className="flex items-center gap-1 pr-2">
                <button
                  ref={(b) => {
                    if (b) entetes.current.set(cle, b)
                    else entetes.current.delete(cle)
                  }}
                  type="button"
                  aria-expanded={ouvert}
                  aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                  title="Alt + ↑ / ↓ pour déplacer"
                  onClick={() =>
                    setOuverts((o) => {
                      const n = new Set(o)
                      if (n.has(cle)) n.delete(cle)
                      else n.add(cle)
                      return n
                    })
                  }
                  onKeyDown={(e) => clavier(e, i)}
                  className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm text-white/85 hover:bg-white/[0.03]"
                >
                  <ChevronRight className={cx('h-4 w-4 shrink-0 text-white/40 transition-transform', ouvert && 'rotate-90')} aria-hidden />
                  <span className="shrink-0 text-xs text-white/35 tabular-nums">{i + 1}</span>
                  <span className="truncate">{nom}</span>
                </button>
                <Button taille="icone" variante="fantome" aria-label={`Monter « ${nom} »`} disabled={i === 0} onClick={() => deplacer(i, -1)} icone={<ArrowUp className="h-4 w-4" aria-hidden />} />
                <Button
                  taille="icone"
                  variante="fantome"
                  aria-label={`Descendre « ${nom} »`}
                  disabled={i === elements.length - 1}
                  onClick={() => deplacer(i, 1)}
                  icone={<ArrowDown className="h-4 w-4" aria-hidden />}
                />
                <Button
                  taille="icone"
                  variante="fantome"
                  aria-label={`Supprimer « ${nom} »`}
                  disabled={elements.length <= min}
                  onClick={() => supprimer(i)}
                  icone={<Trash2 className="h-4 w-4" aria-hidden />}
                  className="hover:text-red-300"
                />
              </div>
              {ouvert ? <div className="space-y-4 border-t border-white/[0.06] px-4 py-4">{rendu(el, (n) => onChange(elements.map((x, j) => (j === i ? n : x))), i)}</div> : null}
            </li>
          )
        })}
      </ol>
      {elements.length < max ? (
        <Button variante="secondaire" taille="sm" onClick={ajouter} icone={<Plus className="h-4 w-4" aria-hidden />}>
          Ajouter : {libelleElement.toLowerCase()}
        </Button>
      ) : null}
    </div>
  )
}
