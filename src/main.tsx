import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import App from './App.tsx'
import { AppDataContext, lireAppData } from './app-data'
import { SiteConfigContext } from './config'
import { ContenuContext, MagasinContenu, chargeurApi } from './content/contexte'
import './index.css'

const rootElement = document.getElementById('root')!
const data = lireAppData()
const contenu = new MagasinContenu(data.contenu, chargeurApi)

const app = (
  <React.StrictMode>
    <AppDataContext value={data}>
      <SiteConfigContext value={data.site}>
        <ContenuContext value={contenu}>
          <BrowserRouter>
            <App />
          </BrowserRouter>
        </ContenuContext>
      </SiteConfigContext>
    </AppDataContext>
  </React.StrictMode>
)

// Page rendue par le serveur (cas normal) : on HYDRATE le HTML existant.
// Racine vide (rendu serveur en échec) : rendu client classique.
if (rootElement.hasChildNodes()) {
  ReactDOM.hydrateRoot(rootElement, app)
} else {
  // Les pages déclarent elles-mêmes leurs métadonnées (balises natives de
  // React 19, hissées dans <head>). On retire les versions statiques du
  // gabarit, sinon elles resteraient en double (deux <title>, deux canonical,
  // robots contradictoires).
  document.head
    .querySelectorAll('title, meta[name="description"], meta[name="robots"], link[rel="canonical"]')
    .forEach((el) => el.remove())
  ReactDOM.createRoot(rootElement).render(app)
}
