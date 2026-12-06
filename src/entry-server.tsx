import { StrictMode } from 'react'
import { prerender } from 'react-dom/static'
import { StaticRouter } from 'react-router'
import App from './App'
import { AppDataContext, type AppData } from './app-data'
import { SiteConfigContext } from './config'
import { SsrStatusContext } from './ssr-context'
import { ContenuContext, MagasinContenu } from './content/contexte'

/** Adresses des images du contenu (le serveur s'en sert pour l'icône et le JSON-LD). */
export { urlImage } from './content/images'

/**
 * Entrée du rendu serveur, appelée par le serveur Hono (server/ssr.ts) pour
 * chaque page. `prerender` attend la résolution des composants chargés à la
 * demande (React.lazy) : le HTML est complet, puis hydraté par le navigateur
 * (src/main.tsx) avec les mêmes données.
 *
 * SÉCURITÉ SSR : aucun accès navigateur au moment du rendu. Les composants
 * n'utilisent `window`/`document` qu'en effets (useEffect) ou en gestionnaires
 * d'évènements, jamais exécutés ici. motion rend son état `initial`. Les
 * métadonnées (<title>, <meta>, <link>) sont natives de React 19 : émises en
 * tête du rendu, le serveur les déplace dans le <head> (server/html.ts).
 */
export async function render(url: string, data: AppData): Promise<{ html: string; status: number }> {
  const ssr = { status: 200 }
  const { prelude } = await prerender(
    <StrictMode>
      <AppDataContext value={data}>
        <SiteConfigContext value={data.site}>
          <ContenuContext value={new MagasinContenu(data.contenu)}>
            <SsrStatusContext value={ssr}>
              <StaticRouter location={url}>
                <App />
              </StaticRouter>
            </SsrStatusContext>
          </ContenuContext>
        </SiteConfigContext>
      </AppDataContext>
    </StrictMode>,
    // Pas de découpage progressif : un gros bloc <Suspense> serait sinon émis
    // à part avec un script en ligne pour le révéler, bloqué par la CSP
    // (script-src 'self'). Le HTML reste d'un seul tenant.
    { progressiveChunkSize: Number.MAX_SAFE_INTEGER },
  )
  const html = await new Response(prelude).text()
  return { html, status: ssr.status }
}
