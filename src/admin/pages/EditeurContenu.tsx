// Édition d'une section du site (ou des réglages, ou d'une page légale) :
// formulaire généré depuis le schéma, aperçu avec le vrai composant du site,
// brouillon, publication, historique des versions et restauration.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { ExternalLink, History, Monitor, RotateCcw, Save, Send, Smartphone, Trash2, Undo2 } from 'lucide-react'
import { SCHEMAS, type CleContenu } from '../../content/schemas'
import { Alert, Badge, Button, Card, Dialog, EmptyState, Field, Input, PanneauOnglet, Tabs, useToast } from '../../ui'
import { EnTetePage, dateCourte } from '../Layout'
import { requete, useDonnees, type ProblemeChamp } from '../api'
import { CHEMIN_PUBLIC, libelleSection } from '../navigation'
import { SOURCES_IMAGES } from '../images'
import { FormulaireSchema, libelleChemin } from '../formulaire/FormulaireSchema'

export const estCleSection = (v: string): v is CleContenu => v in SCHEMAS && v !== 'reglages'

interface Auteur {
  id: string
  nom: string
}

interface EtatSection {
  cle: CleContenu
  libelle: string
  defaut: unknown
  publie: unknown
  personnalise: boolean
  brouillon: unknown
  brouillonLe: string | null
  brouillonPar: Auteur | null
  publieLe: string | null
  publiePar: Auteur | null
}

interface Revision {
  id: string
  message: string | null
  createdAt: string
  author: Auteur | null
}

const DESCRIPTIONS: Partial<Record<CleContenu, string>> = {
  reglages: 'Nom du serveur, liens, contact, hébergeur et référencement : utilisés dans tout le site.',
  cgu: 'Les variables {{nom}}, {{domaine}}, {{contact}}… sont remplacées par les réglages du site.',
  'mentions-legales': 'Les variables {{nom}}, {{domaine}}, {{contact}}… sont remplacées par les réglages du site.',
  confidentialite: 'Les variables {{nom}}, {{domaine}}, {{contact}}… sont remplacées par les réglages du site.',
}

const versCarte = (issues: readonly ProblemeChamp[]) => new Map(issues.map((i) => [i.chemin, i.message]))

export default function EditeurContenu({ cle }: { cle: CleContenu }) {
  const toast = useToast()
  const url = `/api/admin/contenu/${cle}`
  const { data, erreur, chargement, recharger } = useDonnees<EtatSection>(url)
  const schema = SCHEMAS[cle]
  const [valeur, setValeur] = useState<unknown>(null)
  const [reference, setReference] = useState('')
  const [erreursServeur, setErreursServeur] = useState<Map<string, string>>(new Map())
  const [envoi, setEnvoi] = useState<null | 'brouillon' | 'publier' | 'abandon'>(null)
  const [fenetre, setFenetre] = useState<null | 'publier' | 'abandon' | 'revisions'>(null)
  const [message, setMessage] = useState('')
  const [vue, setVue] = useState<'formulaire' | 'apercu'>('formulaire')

  useEffect(() => {
    if (!data) return
    const v = data.brouillon ?? data.publie
    setValeur(v)
    setReference(JSON.stringify(v))
    setErreursServeur(new Map())
  }, [data])

  const modifie = valeur !== null && JSON.stringify(valeur) !== reference
  const validation = useMemo(() => (valeur === null ? null : schema.safeParse(valeur)), [schema, valeur])
  const erreursClient = useMemo(
    () => versCarte(validation && !validation.success ? validation.error.issues.map((i) => ({ chemin: i.path.join('.'), message: i.message })) : []),
    [validation],
  )
  const erreurs = erreursServeur.size ? erreursServeur : erreursClient

  // Quitter la page avec des modifications non enregistrées : confirmation du navigateur.
  useEffect(() => {
    if (!modifie) return
    const avant = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', avant)
    return () => window.removeEventListener('beforeunload', avant)
  }, [modifie])

  const changer = (v: unknown) => {
    setValeur(v)
    if (erreursServeur.size) setErreursServeur(new Map())
  }

  const echec = (r: { erreur: string | null; details?: ProblemeChamp[] }) => {
    if (r.details?.length) setErreursServeur(versCarte(r.details))
    toast(r.details?.length ? `${r.erreur} : ${r.details.length} champ(s) à corriger.` : (r.erreur ?? 'Erreur'), 'erreur')
  }

  const enregistrer = async () => {
    setEnvoi('brouillon')
    const r = await requete<{ brouillon: unknown }>('PUT', `${url}/brouillon`, { data: valeur })
    setEnvoi(null)
    if (!r.ok) return echec(r)
    toast('Brouillon enregistré. Le site n’a pas changé.', 'succes')
    await recharger()
  }

  const publier = async () => {
    setEnvoi('publier')
    const r = await requete<{ publie: unknown }>('POST', `${url}/publier`, { data: valeur, message: message.trim() || undefined })
    setEnvoi(null)
    if (!r.ok) return echec(r)
    setFenetre(null)
    setMessage('')
    toast('Publié : le site affiche la nouvelle version.', 'succes')
    await recharger()
  }

  const abandonner = async () => {
    setEnvoi('abandon')
    const r = await requete('DELETE', `${url}/brouillon`)
    setEnvoi(null)
    setFenetre(null)
    if (!r.ok) return echec(r)
    toast('Brouillon abandonné.', 'info')
    await recharger()
  }

  if (chargement && !data) return <p className="text-sm text-white/40">Chargement…</p>
  if (erreur || !data) return <Alert ton="erreur">{erreur ?? 'Section indisponible'}</Alert>

  const cheminPublic = CHEMIN_PUBLIC[cle] ?? '/'
  const statut = modifie ? (
    <Badge ton="alerte">Modifications non enregistrées</Badge>
  ) : data.brouillon ? (
    <Badge ton="alerte">Brouillon non publié</Badge>
  ) : data.personnalise ? (
    <Badge ton="succes">Publié</Badge>
  ) : (
    <Badge>Contenu d'origine</Badge>
  )

  const formulaire = (
    <Card>
      {erreurs.size ? (
        <div className="mb-5">
          <Alert ton="erreur">
            <p className="font-medium">À corriger avant de publier :</p>
            <ul className="mt-1 list-disc pl-5 text-[13px]">
              {[...erreurs].slice(0, 6).map(([chemin, m]) => (
                <li key={chemin}>
                  {libelleChemin(schema, chemin)} : {m}
                </li>
              ))}
            </ul>
          </Alert>
        </div>
      ) : null}
      {valeur !== null ? <FormulaireSchema schema={schema} valeur={valeur} onChange={changer} erreurs={erreurs} images={SOURCES_IMAGES} /> : null}
    </Card>
  )

  return (
    <>
      <EnTetePage
        titre={libelleSection(cle)}
        description={DESCRIPTIONS[cle]}
        actions={
          <>
            <Button variante="fantome" taille="sm" icone={<History className="h-4 w-4" aria-hidden />} onClick={() => setFenetre('revisions')}>
              Versions
            </Button>
            <a
              href={cheminPublic}
              target="_blank"
              rel="noopener"
              className="inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-[13px] font-semibold text-white/70 hover:bg-white/[0.06] hover:text-white"
            >
              <ExternalLink className="h-4 w-4" aria-hidden /> Voir sur le site
            </a>
          </>
        }
      />

      {/* Barre d'actions, collée en haut au défilement. */}
      <div className="sticky top-14 z-20 -mx-4 mb-6 flex flex-wrap items-center gap-x-3 gap-y-2 border-y border-white/[0.06] bg-dark-bg/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:top-0 lg:-mx-8 lg:px-8">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-white/45">
          {statut}
          {data.publieLe ? (
            <span>
              Publié le {dateCourte(data.publieLe)}
              {data.publiePar ? ` par ${data.publiePar.nom}` : ''}
            </span>
          ) : null}
          {data.brouillonLe ? <span>Brouillon du {dateCourte(data.brouillonLe)}</span> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variante="fantome"
            taille="sm"
            icone={<RotateCcw className="h-4 w-4" aria-hidden />}
            onClick={() => {
              changer(structuredClone(data.defaut))
              toast("Contenu d'origine chargé dans le formulaire : publiez pour l'appliquer.", 'info')
            }}
          >
            Contenu d'origine
          </Button>
          {modifie ? (
            <Button variante="fantome" taille="sm" icone={<Undo2 className="h-4 w-4" aria-hidden />} onClick={() => changer(JSON.parse(reference))}>
              Annuler les modifications
            </Button>
          ) : null}
          {data.brouillon && !modifie ? (
            <Button variante="danger" taille="sm" icone={<Trash2 className="h-4 w-4" aria-hidden />} onClick={() => setFenetre('abandon')}>
              Abandonner le brouillon
            </Button>
          ) : null}
          <Button variante="secondaire" taille="sm" disabled={!modifie || erreurs.size > 0} chargement={envoi === 'brouillon'} icone={<Save className="h-4 w-4" aria-hidden />} onClick={() => void enregistrer()}>
            Enregistrer le brouillon
          </Button>
          <Button
            taille="sm"
            disabled={erreurs.size > 0 || (!modifie && !data.brouillon)}
            icone={<Send className="h-4 w-4" aria-hidden />}
            onClick={() => setFenetre('publier')}
          >
            Publier
          </Button>
        </div>
      </div>

      <Tabs
        className="mb-4 xl:hidden"
        label="Affichage"
        actif={vue}
        onChange={(v) => setVue(v as 'formulaire' | 'apercu')}
        onglets={[
          { id: 'formulaire', label: 'Formulaire' },
          { id: 'apercu', label: 'Aperçu' },
        ]}
      />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <PanneauOnglet label="Formulaire" className={vue === 'formulaire' ? '' : 'hidden xl:block'}>
          {formulaire}
        </PanneauOnglet>
        <PanneauOnglet label="Aperçu" className={vue === 'apercu' ? '' : 'hidden xl:block'}>
          <PanneauApercu cle={cle} valeur={valeur} />
        </PanneauOnglet>
      </div>

      <Dialog
        open={fenetre === 'publier'}
        onClose={() => setFenetre(null)}
        titre={`Publier « ${libelleSection(cle)} »`}
        description="La nouvelle version remplace immédiatement l'actuelle sur le site. L'ancienne reste dans l'historique."
        pied={
          <>
            <Button variante="secondaire" onClick={() => setFenetre(null)}>
              Annuler
            </Button>
            <Button chargement={envoi === 'publier'} icone={<Send className="h-4 w-4" aria-hidden />} onClick={() => void publier()}>
              Publier
            </Button>
          </>
        }
      >
        <Field label="Note de version (facultative)" aide="Visible dans l'historique des versions.">
          {(a) => <Input {...a} value={message} maxLength={200} onChange={(e) => setMessage(e.target.value)} placeholder="Ex. : nouveau visuel de saison" />}
        </Field>
      </Dialog>

      <Dialog
        open={fenetre === 'abandon'}
        onClose={() => setFenetre(null)}
        titre="Abandonner le brouillon ?"
        description="Le formulaire revient à la version publiée. Le brouillon est supprimé."
        taille="sm"
        pied={
          <>
            <Button variante="secondaire" onClick={() => setFenetre(null)}>
              Garder
            </Button>
            <Button variante="danger" chargement={envoi === 'abandon'} onClick={() => void abandonner()}>
              Abandonner
            </Button>
          </>
        }
      />

      <Dialog open={fenetre === 'revisions'} onClose={() => setFenetre(null)} titre="Versions publiées" description="Restaurer une version la republie telle quelle (une nouvelle version est ajoutée)." taille="lg">
        {fenetre === 'revisions' ? (
          <ListeRevisions
            url={url}
            onRestauree={async () => {
              setFenetre(null)
              toast('Version restaurée et publiée.', 'succes')
              await recharger()
            }}
          />
        ) : null}
      </Dialog>
    </>
  )
}

function ListeRevisions({ url, onRestauree }: { url: string; onRestauree: () => void }) {
  const { data, erreur } = useDonnees<{ revisions: Revision[] }>(`${url}/revisions`)
  const [aConfirmer, setAConfirmer] = useState<string | null>(null)
  const [envoi, setEnvoi] = useState(false)
  const [echec, setEchec] = useState<string | null>(null)
  if (erreur) return <Alert ton="erreur">{erreur}</Alert>
  if (!data) return <p className="text-white/40">Chargement…</p>
  if (!data.revisions.length) return <EmptyState icone={<History className="h-5 w-5" />} titre="Aucune version" description="Les versions apparaissent ici à chaque publication." />
  return (
    <div className="space-y-3">
      {echec ? <Alert ton="erreur">{echec}</Alert> : null}
      <ol className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.08]">
        {data.revisions.map((r, i) => (
          <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm text-white">
                {dateCourte(r.createdAt)} {i === 0 ? <Badge ton="succes">En ligne</Badge> : null}
              </p>
              <p className="text-xs text-white/45">
                {r.author?.nom ?? 'Compte supprimé'}
                {r.message ? ` · ${r.message}` : ''}
              </p>
            </div>
            {i > 0 ? (
              aConfirmer === r.id ? (
                <div className="flex gap-2">
                  <Button taille="sm" variante="secondaire" onClick={() => setAConfirmer(null)}>
                    Annuler
                  </Button>
                  <Button
                    taille="sm"
                    chargement={envoi}
                    onClick={async () => {
                      setEnvoi(true)
                      const res = await requete('POST', `${url}/revisions/${r.id}/restaurer`, {})
                      setEnvoi(false)
                      if (res.ok) onRestauree()
                      else setEchec(res.erreur)
                    }}
                  >
                    Confirmer la restauration
                  </Button>
                </div>
              ) : (
                <Button taille="sm" variante="secondaire" icone={<RotateCcw className="h-4 w-4" aria-hidden />} onClick={() => setAConfirmer(r.id)}>
                  Restaurer
                </Button>
              )
            ) : null}
          </li>
        ))}
      </ol>
    </div>
  )
}

/** Fenêtres simulées par l'aperçu (largeur × hauteur en pixels CSS). */
const FORMATS = { bureau: { l: 1280, h: 800 }, mobile: { l: 390, h: 844 } } as const
/** Hauteur maximale du panneau d'aperçu. */
const HAUTEUR_MAX = 720

/**
 * Aperçu : la page /admin/apercu/<clé> (vrais composants du site) dans une
 * iframe de même origine, à l'échelle du panneau. Le contenu du formulaire lui
 * est transmis par postMessage (origine vérifiée des deux côtés).
 */
function PanneauApercu({ cle, valeur }: { cle: CleContenu; valeur: unknown }) {
  const [format, setFormat] = useState<keyof typeof FORMATS>('bureau')
  const cadre = useRef<HTMLIFrameElement>(null)
  const conteneur = useRef<HTMLDivElement>(null)
  const [largeur, setLargeur] = useState(0)
  const pret = useRef(false)

  const envoyer = useCallback(() => {
    const fenetre = cadre.current?.contentWindow
    if (fenetre && pret.current && valeur !== null) fenetre.postMessage({ type: 'apercu', cle, data: valeur }, window.location.origin)
  }, [cle, valeur])

  useEffect(() => {
    const recevoir = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== cadre.current?.contentWindow) return
      if ((e.data as { type?: string })?.type === 'apercu-pret') {
        pret.current = true
        envoyer()
      }
    }
    window.addEventListener('message', recevoir)
    return () => window.removeEventListener('message', recevoir)
  }, [envoyer])

  useEffect(() => {
    const t = setTimeout(envoyer, 120)
    return () => clearTimeout(t)
  }, [envoyer])

  useEffect(() => {
    const el = conteneur.current
    if (!el) return
    const obs = new ResizeObserver(([e]) => setLargeur(e.contentRect.width))
    obs.observe(el)
    return () => obs.disconnect()
  }, [])

  const f = FORMATS[format]
  const echelle = largeur ? Math.min(1, largeur / f.l, HAUTEUR_MAX / f.h) : 0

  return (
    <div className="xl:sticky xl:top-20">
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className="text-[13px] font-medium text-white/70">Aperçu (non publié)</p>
        <Tabs
          label="Format de l'aperçu"
          actif={format}
          onChange={(v) => setFormat(v as keyof typeof FORMATS)}
          onglets={[
            { id: 'bureau', label: <><Monitor className="h-3.5 w-3.5" aria-hidden /> Bureau</> },
            { id: 'mobile', label: <><Smartphone className="h-3.5 w-3.5" aria-hidden /> Mobile</> },
          ]}
        />
      </div>
      <div ref={conteneur} className="w-full">
        <div className="mx-auto overflow-hidden rounded-xl border border-white/10 bg-black" style={{ width: f.l * echelle, height: f.h * echelle }}>
          <iframe
            ref={cadre}
            src={`/admin/apercu/${cle}`}
            title={`Aperçu : ${libelleSection(cle)}`}
            style={{ width: f.l, height: f.h, transform: `scale(${echelle})`, transformOrigin: '0 0', border: 0 }}
          />
        </div>
      </div>
      <p className="mt-2 text-xs text-white/35">
        L'aperçu utilise les composants du site.{' '}
        <Link to="/admin/medias" className="text-white/55 underline-offset-2 hover:underline">
          Gérer les médias
        </Link>
      </p>
    </div>
  )
}
