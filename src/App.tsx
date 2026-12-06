import { lazy, Suspense } from 'react'
import { Routes, Route } from 'react-router'
import { LazyMotion, domAnimation } from 'motion/react'
import Navbar from './components/Navbar'
import Hero from './components/Hero'
import Features from './components/Features'
import Lore from './components/Lore'
import Activities from './components/Activities'
import LegalIllegal from './components/LegalIllegal'
import Gallery from './components/Gallery'
import CallToAction from './components/CallToAction'
import FAQ from './components/FAQ'
import Footer from './components/Footer'
import ErrorBoundary from './components/ErrorBoundary'
import { useSiteUrl } from './config'
import { useReglages, useSections } from './content/contexte'
import { urlImage } from './content/images'
import { SECTIONS_ACCUEIL } from './content/pages'

const PageLegale = lazy(() => import('./pages/PageLegale'))
const NotFound = lazy(() => import('./pages/NotFound'))
const Reglement = lazy(() => import('./pages/Reglement'))
// Administration et assistant d'installation : chunk à part, jamais chargé
// par les pages publiques.
const AdminApp = lazy(() => import('./admin/AdminApp'))

function HomePage() {
  useSections(SECTIONS_ACCUEIL)
  const siteUrl = useSiteUrl()
  const { seo } = useReglages()
  const imagePartage = urlImage(seo.image)
  const ogImage = imagePartage.startsWith('/') ? `${siteUrl}${imagePartage}` : imagePartage
  return (
    <div className="min-h-screen bg-dark-bg text-white">
      <>
        <title>{seo.titre}</title>
        <meta name="description" content={seo.description} />
        <meta name="keywords" content={seo.motsCles} />
        <meta name="robots" content="index, follow" />
        <meta name="theme-color" content="#0A0A0B" />

        {/* Open Graph */}
        <meta property="og:title" content={seo.titre} />
        <meta property="og:description" content={seo.descriptionPartage} />
        <meta property="og:type" content="website" />
        <meta property="og:url" content={siteUrl} />
        <meta property="og:image" content={ogImage} />
        <meta property="og:site_name" content={seo.nomSite} />
        <meta property="og:locale" content="fr_FR" />

        {/* Twitter Card */}
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={seo.titre} />
        <meta name="twitter:description" content={seo.descriptionTwitter} />
        <meta name="twitter:image" content={ogImage} />

        <link rel="canonical" href={siteUrl} />
      </>

      <Navbar />

      <main id="contenu">
        <Hero />
        <Features />
        <Lore />
        <LegalIllegal />
        <Activities />
        <Gallery />
        <CallToAction />
        <FAQ />
      </main>

      <Footer />
    </div>
  )
}

function App() {
  // Animations : composants `m` + fonctions `domAnimation` (animations,
  // variantes, sortie, survol, apparition), chargées tout de suite pour que le
  // rendu serveur et l'hydratation restent identiques. `strict` interdit le
  // composant `motion` complet, qui embarquerait tout.
  return (
    <LazyMotion features={domAnimation} strict>
      <ErrorBoundary
        fallback={
          <div className="min-h-screen bg-dark-bg text-white flex items-center justify-center">
            <p className="text-white/60 text-sm">
              Une erreur inattendue est survenue. Rechargez la page.
            </p>
          </div>
        }
      >
        <Suspense fallback={<div className="min-h-screen bg-dark-bg" />}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/cgu" element={<PageLegale cle="cgu" chemin="/cgu" />} />
            <Route path="/mentions-legales" element={<PageLegale cle="mentions-legales" chemin="/mentions-legales" />} />
            <Route path="/confidentialite" element={<PageLegale cle="confidentialite" chemin="/confidentialite" />} />
            <Route path="/reglement" element={<Reglement />} />
            <Route path="/reglement/:category" element={<Reglement />} />
            <Route path="/reglement/:category/:page" element={<Reglement />} />
            <Route path="/setup" element={<AdminApp />} />
            <Route path="/admin/*" element={<AdminApp />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
    </LazyMotion>
  )
}

export default App
