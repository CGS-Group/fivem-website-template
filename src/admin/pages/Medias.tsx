// Bibliothèque de médias : envoi (JPEG, PNG, WebP, AVIF, GIF ; converti en
// WebP par le serveur), liste, suppression d'un média inutilisé.
import { useRef, useState } from 'react'
import { ImagePlus, Trash2, Upload } from 'lucide-react'
import { Alert, Badge, Button, Card, Dialog, EmptyState, cx, useToast } from '../../ui'
import { EnTetePage, dateCourte } from '../Layout'
import { requete, useDonnees } from '../api'
import { envoyerMedia, type Media } from '../images'

const taille = (o: number) => (o > 1024 * 1024 ? `${(o / 1024 / 1024).toFixed(1)} Mo` : `${Math.max(1, Math.round(o / 1024))} Ko`)

export default function Medias() {
  const toast = useToast()
  const { data, erreur, chargement, recharger } = useDonnees<{ tailleMax: number; medias: Media[] }>('/api/admin/medias')
  const [envoi, setEnvoi] = useState(false)
  const [survol, setSurvol] = useState(false)
  const [aSupprimer, setASupprimer] = useState<Media | null>(null)
  const [suppression, setSuppression] = useState(false)
  const champ = useRef<HTMLInputElement>(null)

  const envoyer = async (fichiers: FileList | null | undefined) => {
    if (!fichiers?.length) return
    setEnvoi(true)
    let ok = 0
    for (const f of Array.from(fichiers).slice(0, 10)) {
      try {
        await envoyerMedia(f)
        ok++
      } catch (e) {
        toast(`${f.name} : ${(e as Error).message}`, 'erreur')
      }
    }
    setEnvoi(false)
    if (champ.current) champ.current.value = ''
    if (ok) toast(ok > 1 ? `${ok} images envoyées.` : 'Image envoyée.', 'succes')
    await recharger()
  }

  const supprimer = async () => {
    if (!aSupprimer) return
    setSuppression(true)
    const r = await requete('DELETE', `/api/admin/medias/${aSupprimer.id}`)
    setSuppression(false)
    setASupprimer(null)
    if (!r.ok) return toast(r.erreur ?? 'Suppression impossible', 'erreur')
    toast('Média supprimé.', 'succes')
    await recharger()
  }

  const max = data ? Math.round(data.tailleMax / 1024 / 1024) : 8
  return (
    <>
      <EnTetePage
        titre="Médias"
        description={`Images utilisables dans le contenu du site. JPEG, PNG, WebP, AVIF ou GIF, ${max} Mo et 25 mégapixels au plus : converties en WebP, en trois largeurs.`}
        actions={
          <Button chargement={envoi} icone={<Upload className="h-4 w-4" aria-hidden />} onClick={() => champ.current?.click()}>
            Envoyer des images
          </Button>
        }
      />
      <input
        ref={champ}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp,image/avif,image/gif"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => void envoyer(e.target.files)}
      />
      <div
        onDragOver={(e) => {
          e.preventDefault()
          setSurvol(true)
        }}
        onDragLeave={() => setSurvol(false)}
        onDrop={(e) => {
          e.preventDefault()
          setSurvol(false)
          void envoyer(e.dataTransfer.files)
        }}
        className={cx('mb-6 rounded-xl border border-dashed px-6 py-5 text-center text-sm transition-colors', survol ? 'border-crimson-light bg-crimson/10 text-white' : 'border-white/15 text-white/45')}
      >
        Déposez des images ici pour les envoyer.
      </div>

      {erreur ? (
        <Alert ton="erreur">{erreur}</Alert>
      ) : chargement && !data ? (
        <p className="text-sm text-white/40">Chargement…</p>
      ) : !data?.medias.length ? (
        <Card>
          <EmptyState
            icone={<ImagePlus className="h-5 w-5" />}
            titre="Aucun média"
            description="Les images fournies avec le site restent disponibles dans les formulaires. Envoyez les vôtres pour les remplacer."
          />
        </Card>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {data.medias.map((m) => (
            <li key={m.id} className="overflow-hidden rounded-xl border border-white/[0.08] bg-dark-card">
              <a href={m.url} target="_blank" rel="noopener" className="block aspect-video bg-black/40">
                <img src={m.url.replace(/\.webp$/, '-640.webp')} alt={m.originalName} loading="lazy" className="h-full w-full object-cover" />
              </a>
              <div className="flex items-start gap-2 p-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-white" title={m.originalName}>
                    {m.originalName}
                  </p>
                  <p className="text-xs text-white/40">
                    {m.width} × {m.height} · {taille(m.size)} · {dateCourte(m.createdAt)}
                  </p>
                  <div className="mt-1.5">{m.utilise ? <Badge ton="accent">Utilisé</Badge> : <Badge>Inutilisé</Badge>}</div>
                </div>
                <Button
                  taille="icone"
                  variante="fantome"
                  aria-label={`Supprimer ${m.originalName}`}
                  title={m.utilise ? 'Utilisé par le contenu : retirez-le d’abord' : 'Supprimer'}
                  disabled={m.utilise}
                  onClick={() => setASupprimer(m)}
                  icone={<Trash2 className="h-4 w-4" aria-hidden />}
                  className="hover:text-red-300"
                />
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={aSupprimer !== null}
        onClose={() => setASupprimer(null)}
        titre="Supprimer ce média ?"
        description="Le fichier et ses variantes sont effacés définitivement."
        taille="sm"
        pied={
          <>
            <Button variante="secondaire" onClick={() => setASupprimer(null)}>
              Annuler
            </Button>
            <Button variante="danger" chargement={suppression} onClick={() => void supprimer()}>
              Supprimer
            </Button>
          </>
        }
      >
        {aSupprimer?.originalName}
      </Dialog>
    </>
  )
}
