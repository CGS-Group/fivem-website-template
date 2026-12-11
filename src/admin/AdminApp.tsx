import { lazy, Suspense, useContext, useEffect, useState } from 'react'
import { Route, Routes, useLocation, useParams } from 'react-router'
import { AppDataContext } from '../app-data'
import { estCleSection } from './pages/EditeurContenu'
import { Alert, Button, EmptyState, ToastProvider } from '../ui'
import AdminShell, { Avatar } from './AdminShell'
import SetupPage from './SetupPage'
import { Layout } from './Layout'
import { connexionDiscord, deconnexion } from './api'
import { aLeRole } from './navigation'
import type { AdminState, Role, UtilisateurVue } from './types'
import Tableau from './pages/Tableau'
import EditeurContenu from './pages/EditeurContenu'
import './admin.css'

// Écrans plus lourds (éditeur Tiptap, tableaux) chargés à la demande.
const ReglementAdmin = lazy(() => import('./pages/ReglementAdmin'))
const Medias = lazy(() => import('./pages/Medias'))
const Utilisateurs = lazy(() => import('./pages/Utilisateurs'))
const Journal = lazy(() => import('./pages/Journal'))
const Apercu = lazy(() => import('./pages/Apercu'))
const AdresseSite = lazy(() => import('./pages/AdresseSite'))

/**
 * Administration (chunk chargé à la demande, avec sa feuille de style) :
 * assistant /setup, connexion, puis les écrans /admin. Les données de session
 * viennent du serveur avec la page ; les écrans lisent l'API.
 */
export default function AdminApp() {
  const { pathname } = useLocation()
  const data = useContext(AppDataContext)

  if (pathname === '/setup') {
    return data.setup ? <SetupPage state={data.setup} /> : <Rechargement />
  }
  if (!data.admin) return <Rechargement />
  switch (data.admin.view) {
    case 'home':
      break
    case 'forbidden':
      return <AccesRefuse state={data.admin} />
    default:
      return <Connexion state={data.admin} />
  }
  const user = data.admin.user!
  if (pathname.startsWith('/admin/apercu/')) {
    return (
      <Suspense fallback={null}>
        <Apercu />
      </Suspense>
    )
  }
  return (
    <ToastProvider>
      <Layout user={user}>
        <Suspense fallback={<p className="text-sm text-white/40">Chargement…</p>}>
          <Routes>
            <Route index element={<Tableau user={user} />} />
            <Route path="reglages" element={<Protege user={user} role="ADMIN"><EditeurContenu cle="reglages" /><AdresseSite /></Protege>} />
            <Route path="contenu/:cle" element={<RouteContenu />} />
            <Route path="reglement" element={<ReglementAdmin user={user} />} />
            <Route path="medias" element={<Medias />} />
            <Route path="utilisateurs" element={<Protege user={user} role="ADMIN"><Utilisateurs user={user} /></Protege>} />
            <Route path="journal" element={<Protege user={user} role="ADMIN"><Journal /></Protege>} />
            <Route path="*" element={<Introuvable />} />
          </Routes>
        </Suspense>
      </Layout>
    </ToastProvider>
  )
}

function RouteContenu() {
  const { cle } = useParams()
  return cle && estCleSection(cle) ? <EditeurContenu key={cle} cle={cle} /> : <Introuvable />
}

function Protege({ user, role, children }: { user: UtilisateurVue; role: Role; children: React.ReactNode }) {
  return aLeRole(user.role, role) ? children : <Alert ton="erreur">Cet écran est réservé aux administrateurs.</Alert>
}

function Introuvable() {
  return <EmptyState titre="Page introuvable" description="Cet écran de l'administration n'existe pas." />
}

/** Navigation côté client sans données du serveur : on recharge la page. */
function Rechargement() {
  useEffect(() => {
    window.location.reload()
  }, [])
  return <div className="min-h-screen bg-dark-bg" />
}

function Connexion({ state }: { state: AdminState }) {
  const [erreur, setErreur] = useState<string | null>(state.error)
  const [envoi, setEnvoi] = useState(false)
  return (
    <AdminShell title="Administration">
      {erreur ? <Alert ton="erreur">{erreur}</Alert> : null}
      {state.discordConfigured ? (
        <>
          <p>Connectez-vous avec votre compte Discord pour accéder à l'administration du site.</p>
          <Button
            chargement={envoi}
            onClick={async () => {
              setEnvoi(true)
              const e = await connexionDiscord('/admin')
              if (e) {
                setErreur(e)
                setEnvoi(false)
              }
            }}
          >
            Se connecter avec Discord
          </Button>
        </>
      ) : (
        <p>
          La connexion Discord n'est pas encore configurée.{' '}
          {state.setupOpen ? (
            <a href="/setup" className="text-orange-400 hover:underline">
              Terminer l'installation
            </a>
          ) : state.discordSecours ? (
            <>
              Le secret de l'application Discord ne peut plus être déchiffré (AUTH_SECRET a changé ?). Ouvrez le{' '}
              <a href="/setup" className="text-orange-400 hover:underline">
                mode secours
              </a>{' '}
              avec le code affiché dans les journaux du serveur, ou renseignez DISCORD_CLIENT_ID et DISCORD_CLIENT_SECRET.
            </>
          ) : (
            'Renseignez DISCORD_CLIENT_ID et DISCORD_CLIENT_SECRET.'
          )}
        </p>
      )}
    </AdminShell>
  )
}

function AccesRefuse({ state }: { state: AdminState }) {
  const user = state.user!
  return (
    <AdminShell title="Accès refusé">
      <div className="flex items-center gap-4">
        <Avatar name={user.name} image={user.image} />
        <p className="text-white">{user.name}</p>
      </div>
      <p>Ce compte Discord n'a pas accès à l'administration. Demandez un rôle à un administrateur du site.</p>
      <Button variante="secondaire" onClick={() => void deconnexion()}>
        Se déconnecter
      </Button>
    </AdminShell>
  )
}
