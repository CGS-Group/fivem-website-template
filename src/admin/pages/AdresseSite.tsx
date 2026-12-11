// Adresse publique du site (enregistrée par l'assistant d'installation) :
// sert aux liens absolus, au sitemap et à l'URL de redirection Discord.
// Seul le propriétaire l'enregistre, et seulement l'adresse depuis laquelle il
// consulte l'administration ; pour changer de domaine : SITE_URL.
import { useEffect, useState, type FormEvent } from 'react'
import { Alert, Button, Card, Field, Input, useToast } from '../../ui'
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

  useEffect(() => {
    if (data) setValeur(data.enregistree ?? data.actuelle)
  }, [data])

  if (erreur) return <Alert ton="erreur">{erreur}</Alert>
  if (!data) return null

  async function enregistrer(e: FormEvent) {
    e.preventDefault()
    setEnvoi(true)
    setProbleme(null)
    const r = await requete<VueAdresse>('PUT', '/api/admin/adresse', { siteUrl: valeur })
    setEnvoi(false)
    if (!r.ok) {
      setProbleme(r.erreur)
      return
    }
    toast('Adresse du site enregistrée.', 'succes')
    void recharger()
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
        <form onSubmit={enregistrer} className="space-y-4">
          <Field
            label="Adresse publique"
            aide="Seule l'adresse depuis laquelle vous consultez l'administration peut être enregistrée (ex. https://mon-serveur.fr, sans chemin). Pour changer de domaine, définissez la variable d'environnement SITE_URL, puis mettez à jour l'URL de redirection dans votre application Discord (onglet OAuth2)."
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
    </Card>
  )
}
