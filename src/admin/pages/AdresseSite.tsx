// Adresse publique du site (enregistrée par l'assistant d'installation) :
// sert aux liens absolus, au sitemap et à l'URL de redirection Discord.
import { useEffect, useState, type FormEvent } from 'react'
import { Alert, Button, Card, Field, Input, useToast } from '../../ui'
import { requete, useDonnees } from '../api'

interface VueAdresse {
  actuelle: string
  enregistree: string | null
  depuisEnv: boolean
  callbackDiscord: string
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
    // L'origine du site change : recharger depuis la nouvelle adresse.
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
      ) : (
        <form onSubmit={enregistrer} className="space-y-4">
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
    </Card>
  )
}
