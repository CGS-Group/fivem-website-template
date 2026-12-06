// Choix d'une image : aperçu de la valeur, puis fenêtre avec la bibliothèque
// de médias, les images fournies avec le site et l'envoi d'un fichier.
import { useEffect, useRef, useState } from 'react'
import { ImageOff, ImagePlus, Upload } from 'lucide-react'
import { Button } from './Button'
import { Dialog } from './Dialog'
import { EmptyState } from './EmptyState'
import { Tabs } from './Tabs'
import { cx } from './cx'

export interface ImageChoix {
  /** Valeur enregistrée dans le contenu. */
  valeur: string
  /** Adresse affichable. */
  url: string
  nom: string
}

export interface SourcesImages {
  chargerMedias: () => Promise<ImageChoix[]>
  imagesFournies: readonly ImageChoix[]
  envoyer: (fichier: File) => Promise<ImageChoix>
  /** Adresse affichable d'une valeur. */
  url: (valeur: string) => string
}

export interface ImagePickerProps {
  valeur: string
  onChange: (valeur: string) => void
  sources: SourcesImages
  facultative?: boolean
  id?: string
  'aria-describedby'?: string
}

export function ImagePicker({ valeur, onChange, sources, facultative, id, ...aria }: ImagePickerProps) {
  const [ouvert, setOuvert] = useState(false)
  const url = valeur ? sources.url(valeur) : ''
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-16 w-28 shrink-0 items-center justify-center overflow-hidden rounded-md border border-white/10 bg-black/40">
        {url ? <img src={url} alt="" className="h-full w-full object-cover" /> : <ImageOff className="h-5 w-5 text-white/25" aria-hidden />}
      </div>
      <div className="min-w-0 space-y-1.5">
        <p className="truncate text-xs text-white/45" title={valeur}>
          {valeur ? valeur.replace(/^asset:/, 'Image du site : ') : 'Aucune image'}
        </p>
        <div className="flex gap-2">
          <Button id={id} {...aria} variante="secondaire" taille="sm" onClick={() => setOuvert(true)} icone={<ImagePlus className="h-4 w-4" aria-hidden />}>
            Choisir
          </Button>
          {facultative && valeur ? (
            <Button variante="fantome" taille="sm" onClick={() => onChange('')}>
              Retirer
            </Button>
          ) : null}
        </div>
      </div>
      <Dialog open={ouvert} onClose={() => setOuvert(false)} titre="Choisir une image" taille="xl">
        {ouvert ? (
          <Bibliotheque
            sources={sources}
            valeur={valeur}
            onChoix={(v) => {
              onChange(v)
              setOuvert(false)
            }}
          />
        ) : null}
      </Dialog>
    </div>
  )
}

function Bibliotheque({ sources, valeur, onChoix }: { sources: SourcesImages; valeur: string; onChoix: (v: string) => void }) {
  const [onglet, setOnglet] = useState<'medias' | 'site'>(valeur.startsWith('asset:') ? 'site' : 'medias')
  const [medias, setMedias] = useState<ImageChoix[] | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [envoi, setEnvoi] = useState(false)
  const fichier = useRef<HTMLInputElement>(null)

  useEffect(() => {
    sources.chargerMedias().then(setMedias, (e: Error) => setErreur(e.message))
  }, [sources])

  const envoyer = async (f: File | undefined) => {
    if (!f) return
    setEnvoi(true)
    setErreur(null)
    try {
      const m = await sources.envoyer(f)
      onChoix(m.valeur)
    } catch (e) {
      setErreur((e as Error).message)
    } finally {
      setEnvoi(false)
    }
  }

  const liste = onglet === 'site' ? sources.imagesFournies : (medias ?? [])
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          label="Origine des images"
          actif={onglet}
          onChange={(o) => setOnglet(o as 'medias' | 'site')}
          onglets={[
            { id: 'medias', label: 'Médias envoyés' },
            { id: 'site', label: 'Images du site' },
          ]}
        />
        <input ref={fichier} type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/gif" className="sr-only" tabIndex={-1} onChange={(e) => void envoyer(e.target.files?.[0])} />
        <Button taille="sm" chargement={envoi} onClick={() => fichier.current?.click()} icone={<Upload className="h-4 w-4" aria-hidden />}>
          Envoyer une image
        </Button>
      </div>
      {erreur ? <p className="text-sm text-red-300" role="alert">{erreur}</p> : null}
      {onglet === 'medias' && medias === null && !erreur ? <p className="text-sm text-white/40">Chargement…</p> : null}
      {liste.length === 0 && (onglet === 'site' || medias !== null) ? (
        <EmptyState icone={<ImagePlus className="h-5 w-5" />} titre="Aucun média" description="Envoyez une image : elle sera convertie en WebP et proposée ici." />
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {liste.map((m) => (
            <li key={m.valeur}>
              <button
                type="button"
                onClick={() => onChoix(m.valeur)}
                aria-pressed={m.valeur === valeur}
                className={cx(
                  'group block w-full overflow-hidden rounded-lg border text-left transition-colors',
                  m.valeur === valeur ? 'border-crimson-light' : 'border-white/10 hover:border-white/30',
                )}
              >
                <span className="block aspect-video bg-black/40">
                  <img src={m.url} alt="" loading="lazy" className="h-full w-full object-cover" />
                </span>
                <span className="block truncate px-2 py-1.5 text-xs text-white/60">{m.nom}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
