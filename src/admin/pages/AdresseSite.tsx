// Adresse publique du site (enregistrée par l'assistant d'installation) :
// sert aux liens absolus, au sitemap et à l'URL de redirection Discord.
// Seul le propriétaire la modifie ; une adresse différente de celle d'où il
// écrit est confirmée d'abord (l'administration se poursuit ensuite depuis la
// nouvelle adresse ; SITE_URL permet de reprendre la main en cas d'erreur).
import { useEffect, useState, type FormEvent } from 'react'
import { Alert, Button, Card, Dialog, Field, Input, useToast } from '../../ui'
import { requete, useDonnees } from '../api'

interface VueAdresse {
  actuelle: string
  enregistree: string | null
  depuisEnv: boolean
  callbackDiscord: string
  modifiable: boolean
}

export default function AdresseSite() {
  const { data, erreur, recharger } = useDonnees<VueAdresse>('/api/admin/adresse')
  const toast = useToast()
  const [valeur, setValeur] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const [probleme, setProbleme] = useState<string | null>(null)
  /** Adresse différente de celle d'où l'on écrit, en attente de confirmation. */
  const [aConfirmer, setAConfirmer] = useState<string | null>(null)

  useEffect(() => {
    if (data) setValeur(data.enregistree ?? data.actuelle)
  }, [data])

  if (erreur) return <Alert ton="erreur">{erreur}</Alert>
  if (!data) return null

  /** Origine saisie (sans chemin), ou null si la valeur n'est pas une adresse : le serveur répondra. */
  function origineSaisie(): string | null {
    try {
      return new URL(valeur.trim()).origin
    } catch {
      return null
    }
  }

  function demander(e: FormEvent) {
    e.preventDefault()
    const origine = origineSaisie()
    if (origine && origine !== window.location.origin) setAConfirmer(origine)
    else void enregistrer()
  }

  async function enregistrer() {
    setEnvoi(true)
    setProbleme(null)
    const r = await requete<VueAdresse>('PUT', '/api/admin/adresse', { siteUrl: valeur })
    setEnvoi(false)
    setAConfirmer(null)
    if (!r.ok) {
      setProbleme(r.erreur)
      return
    }
    toast('Adresse du site enregistrée.', 'succes')
    // L'origine du site change : continuer depuis la nouvelle adresse.
    if (r.data && r.data.actuelle !== window.location.origin) window.location.assign(`${r.data.actuelle}/admin/reglages`)
    else void recharger()
  }

  return (
    <Card
      className="mt-8"
      titre="Adresse du site"
      description="Utilisée pour les liens absolus (partage, sitemap) et l'URL de redirection de Discord."
    >
      {data.depuisEnv ? (
        <p className="text-sm text-white/70">
          Fixée par la variable d'environnement <code>SITE_URL</code> : <span className="text-white">{data.actuelle}</span>
        </p>
      ) : !data.modifiable ? (
        <p className="text-sm text-white/70">
          Adresse enregistrée : <span className="text-white">{data.enregistree ?? data.actuelle}</span>. Seul le
          propriétaire du site peut l'enregistrer.
        </p>
      ) : (
        <form onSubmit={demander} className="space-y-4">
          <Field
            label="Adresse publique"
            aide="Ex. https://mon-serveur.fr, sans chemin. Si vous la changez, mettez aussi à jour l'URL de redirection dans votre application Discord (onglet OAuth2)."
            erreur={probleme}
          >
            {(a) => (
              <Input {...a} type="url" value={valeur} maxLength={300} onChange={(e) => setValeur(e.target.value)} placeholder="https://mon-serveur.fr" />
            )}
          </Field>
          <Button type="submit" taille="sm" chargement={envoi} disabled={envoi || !valeur.trim()}>
            Enregistrer l'adresse
          </Button>
        </form>
      )}
      <p className="mt-4 text-xs text-white/45">
        URL de redirection Discord : <code className="text-amber-200">{data.callbackDiscord}</code>
      </p>
      <Dialog
        open={aConfirmer !== null}
        onClose={() => setAConfirmer(null)}
        titre="Changer l'adresse du site ?"
        description={`Vous écrivez depuis ${typeof window === 'undefined' ? '' : window.location.origin}. Après l'enregistrement, l'administration et la connexion Discord ne fonctionneront plus que depuis ${aConfirmer ?? ''} : vérifiez qu'elle répond et que son URL de redirection est déclarée dans votre application Discord. En cas d'erreur, la variable d'environnement SITE_URL permet de reprendre la main.`}
        taille="sm"
        pied={
          <>
            <Button variante="secondaire" onClick={() => setAConfirmer(null)}>
              Annuler
            </Button>
            <Button chargement={envoi} onClick={() => void enregistrer()}>
              Changer l'adresse
            </Button>
          </>
        }
      />
    </Card>
  )
}
