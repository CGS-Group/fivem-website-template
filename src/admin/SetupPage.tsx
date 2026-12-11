import { useState, type FormEvent } from 'react'
import AdminShell, { Avatar } from './AdminShell'
import { Alert, Button } from '../ui'
import { connexionDiscord, envoyerJson } from './api'
import type { SetupState } from './types'

const champ =
  'w-full rounded-md border border-white/10 bg-white/5 px-3 py-2 text-sm text-white placeholder:text-white/30 focus:border-orange-500/60 focus:outline-hidden'

function Etape({ numero, titre, fait, children }: { numero: number; titre: string; fait: boolean; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="font-bebas text-xl tracking-wide text-white">
        <span className={fait ? 'text-orange-400' : 'text-white/40'}>{fait ? '✓' : numero}</span> {titre}
      </h2>
      {children}
    </section>
  )
}

/**
 * Assistant d'installation : code, appli Discord, connexion du propriétaire.
 * En mode secours (secret Discord indéchiffrable après l'installation) : code
 * de secours puis appli Discord seulement.
 */
export default function SetupPage({ state }: { state: SetupState }) {
  const [erreur, setErreur] = useState<string | null>(state.error)
  const [envoi, setEnvoi] = useState(false)
  const [code, setCode] = useState('')
  const [clientId, setClientId] = useState(state.discord.clientId ?? '')
  const [clientSecret, setClientSecret] = useState('')
  const [modifierDiscord, setModifierDiscord] = useState(!state.discord.configured)
  const [copie, setCopie] = useState(false)

  async function action(fn: () => Promise<string | null>) {
    setEnvoi(true)
    setErreur(null)
    const e = await fn()
    if (e) {
      setErreur(e)
      setEnvoi(false)
    }
  }

  const validerCode = (e: FormEvent) => {
    e.preventDefault()
    void action(async () => {
      const r = await envoyerJson('/api/setup/code', { code })
      if (!r.ok) return r.erreur
      window.location.reload()
      return null
    })
  }

  const enregistrerDiscord = (e: FormEvent) => {
    e.preventDefault()
    void action(async () => {
      const r = await envoyerJson('/api/setup/discord', { clientId: clientId.trim(), clientSecret: clientSecret.trim() })
      if (!r.ok) return r.erreur
      // Mode secours : l'assistant se referme, retour à la connexion.
      if (state.secours) window.location.assign('/admin/connexion')
      else window.location.reload()
      return null
    })
  }

  const devenirProprietaire = () =>
    action(async () => {
      const r = await envoyerJson('/api/setup/claim')
      if (!r.ok) return r.erreur
      window.location.assign('/admin')
      return null
    })

  const changerDeCompte = () =>
    action(async () => {
      await envoyerJson('/api/auth/sign-out')
      window.location.reload()
      return null
    })

  const discordPret = state.discord.configured && !modifierDiscord
  const secours = state.secours

  return (
    <AdminShell title={secours ? 'Mode secours' : 'Installation'}>
      {secours ? (
        <p>
          Le secret de l'application Discord enregistré ne peut plus être déchiffré (la variable AUTH_SECRET a changé,
          ou le fichier secrets.json a été perdu) : plus personne ne peut se connecter. Ressaisissez l'identifiant et le
          secret de l'application pour rétablir la connexion. Le reste de l'installation n'est pas rouvert.
        </p>
      ) : (
        <p>
          Bienvenue ! Cet assistant relie l'administration du site à Discord et fait de vous son propriétaire. Il
          disparaît une fois l'installation terminée.
        </p>
      )}
      {erreur ? <Alert ton="erreur">{erreur}</Alert> : null}
      {state.secoursEnAttente ? (
        <Alert>
          Identifiants enregistrés ; essayez de{' '}
          <a href="/admin/connexion" className="text-orange-400 hover:underline">
            vous connecter
          </a>
          . Tant qu'aucune connexion n'a réussi, vous pouvez les ressaisir ici.
        </Alert>
      ) : null}

      <Etape numero={1} titre={secours ? 'Code de secours' : "Code d'installation"} fait={state.codeVerified}>
        {state.codeVerified ? (
          <p>Code validé dans ce navigateur.</p>
        ) : (
          <form onSubmit={validerCode} className="space-y-3">
            <p>
              Le code s'affiche dans les journaux du serveur au démarrage (par exemple avec{' '}
              <code className="rounded-sm bg-white/10 px-1.5 py-0.5 text-amber-200">docker logs</code>
              {secours ? <>, ligne « Code de secours »</> : null}). Il prouve que vous avez la main sur le serveur.
            </p>
            <input
              className={champ}
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="XXXX-XXXX"
              autoComplete="off"
              spellCheck={false}
              aria-label={secours ? 'Code de secours' : "Code d'installation"}
            />
            <Button type="submit" disabled={envoi || code.trim().length < 8}>
              Valider
            </Button>
          </form>
        )}
      </Etape>

      <Etape numero={2} titre="Application Discord" fait={discordPret}>
        <p>
          Créez une application sur{' '}
          <a href="https://discord.com/developers/applications" target="_blank" rel="noopener noreferrer" className="text-orange-400 hover:underline">
            discord.com/developers/applications
          </a>
          , puis dans l'onglet OAuth2, ajoutez cette adresse de redirection :
        </p>
        <div className="flex items-center gap-2">
          <code className="flex-1 overflow-x-auto rounded-md border border-white/10 bg-black/60 px-3 py-2 text-amber-200">
            {state.callbackUrl}
          </code>
          <Button
            variante="secondaire"
            onClick={() => {
              void navigator.clipboard?.writeText(state.callbackUrl).then(() => setCopie(true))
            }}
          >
            {copie ? 'Copié' : 'Copier'}
          </Button>
        </div>
        <p className="text-xs text-white/50">
          {secours ? (
            <>
              Adresse du site : <span className="text-white/80">{state.siteUrl}</span> (modifiable ensuite dans les
              réglages de l'administration).
            </>
          ) : state.siteUrlFromEnv ? (
            <>
              Adresse du site fixée par <code>SITE_URL</code> : <span className="text-white/80">{state.siteUrl}</span>.
            </>
          ) : (
            <>
              Adresse du site : <span className="text-white/80">{state.siteUrl}</span>. Elle est enregistrée pendant
              l'installation et sert ensuite à tous les liens du site. Si ce n'est pas son adresse définitive, ouvrez cet
              assistant depuis la bonne adresse (votre domaine en HTTPS) ; elle restera modifiable dans les réglages de
              l'administration.
            </>
          )}
        </p>
        {state.discord.fromEnv ? (
          <p>L'identifiant et le secret de l'application sont fournis par les variables d'environnement.</p>
        ) : discordPret ? (
          <div className="flex flex-wrap items-center gap-3">
            <p>
              Application <span className="text-white">{state.discord.clientId}</span> enregistrée.
            </p>
            {state.codeVerified ? (
              <Button variante="secondaire" onClick={() => setModifierDiscord(true)}>
                Modifier
              </Button>
            ) : null}
          </div>
        ) : (
          <form onSubmit={enregistrerDiscord} className="space-y-3">
            <p>Recopiez ensuite l'identifiant (Client ID) et le secret (Client Secret) de l'onglet OAuth2 :</p>
            <input
              className={champ}
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              placeholder="Client ID"
              inputMode="numeric"
              autoComplete="off"
              aria-label="Client ID"
              disabled={!state.codeVerified}
            />
            <input
              className={champ}
              type="password"
              value={clientSecret}
              onChange={(e) => setClientSecret(e.target.value)}
              placeholder="Client Secret"
              autoComplete="off"
              aria-label="Client Secret"
              disabled={!state.codeVerified}
            />
            <Button type="submit" disabled={envoi || !state.codeVerified || !clientId.trim() || !clientSecret.trim()}>
              Enregistrer
            </Button>
          </form>
        )}
      </Etape>

      {secours ? null : (
        <Etape numero={3} titre="Connexion du propriétaire" fait={false}>
          {!state.user ? (
            <>
              <p>
                Connectez-vous avec Discord pour vérifier la configuration.{' '}
                {state.mode === 'liste-admins'
                  ? 'Seul un compte de ADMIN_DISCORD_IDS pourra devenir propriétaire.'
                  : state.mode === 'role-discord'
                    ? 'Seul un membre ayant le rôle administrateur du serveur Discord pourra devenir propriétaire.'
                    : 'Le premier compte connecté ici deviendra propriétaire du site.'}
              </p>
              <Button
                disabled={envoi || !state.codeVerified || !discordPret}
                onClick={() => void action(() => connexionDiscord('/setup'))}
              >
                Se connecter avec Discord
              </Button>
            </>
          ) : (
            <>
              <div className="flex items-center gap-4">
                <Avatar name={state.user.name} image={state.user.image} />
                <p className="text-white">
                  Connecté en tant que <strong className="font-semibold">{state.user.name}</strong>
                </p>
              </div>
              {state.eligible ? (
                <div className="flex flex-wrap gap-3">
                  <Button disabled={envoi || !state.codeVerified} onClick={() => void devenirProprietaire()}>
                    Devenir propriétaire et terminer
                  </Button>
                  <Button variante="secondaire" disabled={envoi} onClick={() => void changerDeCompte()}>
                    Changer de compte
                  </Button>
                </div>
              ) : (
                <Alert ton="erreur">
                  Ce compte ne peut pas devenir propriétaire
                  {state.mode === 'liste-admins'
                    ? ' : son identifiant Discord ne figure pas dans ADMIN_DISCORD_IDS.'
                    : state.mode === 'role-discord'
                      ? " : il n'a pas le rôle administrateur du serveur Discord."
                      : ' : un administrateur existe déjà.'}
                </Alert>
              )}
              {!state.eligible ? (
                <Button variante="secondaire" disabled={envoi} onClick={() => void changerDeCompte()}>
                  Changer de compte
                </Button>
              ) : null}
            </>
          )}
        </Etape>
      )}
    </AdminShell>
  )
}
