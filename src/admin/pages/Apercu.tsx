// Page d'aperçu (dans l'iframe de l'éditeur) : rend les vrais composants du
// site avec le contenu reçu du formulaire. Messages acceptés seulement de la
// fenêtre parente et de la même origine.
import { Component, Suspense, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { AppDataContext } from '../../app-data'
import { ContenuContext, MagasinContenu, chargeurApi, type CleSection } from '../../content/contexte'
import type { CleContenu, Reglages } from '../../content/schemas'
import Navbar from '../../components/Navbar'
import Hero from '../../components/Hero'
import Features from '../../components/Features'
import Lore from '../../components/Lore'
import LegalIllegal from '../../components/LegalIllegal'
import Activities from '../../components/Activities'
import Gallery from '../../components/Gallery'
import CallToAction from '../../components/CallToAction'
import FAQ from '../../components/FAQ'
import Footer from '../../components/Footer'
import PageLegale from '../../pages/PageLegale'

const RENDUS: Record<CleContenu, () => ReactNode> = {
  reglages: () => (
    <>
      <Navbar />
      <Hero />
      <Footer />
    </>
  ),
  navbar: () => (
    <>
      <Navbar />
      <div className="h-[600px]" />
    </>
  ),
  hero: () => <Hero />,
  // La section remonte sur le bandeau (-mt-8) : marge pour la voir entière.
  features: () => (
    <div className="pt-16">
      <Features />
    </div>
  ),
  lore: () => <Lore />,
  'legal-illegal': () => <LegalIllegal />,
  activities: () => <Activities />,
  gallery: () => <Gallery />,
  cta: () => <CallToAction />,
  faq: () => <FAQ />,
  footer: () => (
    <>
      <div className="h-40" />
      <Footer />
    </>
  ),
  cgu: () => <PageLegale cle="cgu" chemin="/cgu" />,
  'mentions-legales': () => <PageLegale cle="mentions-legales" chemin="/mentions-legales" />,
  confidentialite: () => <PageLegale cle="confidentialite" chemin="/confidentialite" />,
}

/** Erreur de rendu (contenu incomplet) : message, puis nouvel essai au contenu suivant. */
class Garde extends Component<{ children: ReactNode; version: number }, { erreur: boolean }> {
  state = { erreur: false }
  static getDerivedStateFromError() {
    return { erreur: true }
  }
  componentDidUpdate(avant: { version: number }) {
    if (this.state.erreur && avant.version !== this.props.version) this.setState({ erreur: false })
  }
  render() {
    return this.state.erreur ? (
      <p className="p-8 font-dm text-sm text-white/60">Aperçu impossible avec ce contenu : corrigez les champs signalés.</p>
    ) : (
      this.props.children
    )
  }
}

export default function Apercu() {
  const { pathname } = useLocation()
  const cle = pathname.slice('/admin/apercu/'.length) as CleContenu
  const data = useContext(AppDataContext)
  const [recu, setRecu] = useState<{ data: unknown; n: number } | null>(null)

  useEffect(() => {
    const recevoir = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== window.parent) return
      const m = e.data as { type?: string; cle?: string; data?: unknown }
      if (m?.type === 'apercu' && m.cle === cle) setRecu((r) => ({ data: m.data, n: (r?.n ?? 0) + 1 }))
    }
    window.addEventListener('message', recevoir)
    if (window.parent !== window) window.parent.postMessage({ type: 'apercu-pret' }, window.location.origin)
    return () => window.removeEventListener('message', recevoir)
  }, [cle])

  const magasin = useMemo(() => {
    if (!recu) return null
    const reglages = cle === 'reglages' ? (recu.data as Reglages) : data.contenu.reglages
    const sections = cle === 'reglages' ? {} : { [cle as CleSection]: recu.data }
    return new MagasinContenu({ reglages, sections }, chargeurApi)
  }, [recu, cle, data.contenu.reglages])

  const rendu = RENDUS[cle]
  return (
    <>
      <title>Aperçu</title>
      <meta name="robots" content="noindex, nofollow" />
      {magasin && rendu ? (
        <ContenuContext value={magasin}>
          <Garde version={recu?.n ?? 0}>
            <Suspense fallback={null}>{rendu()}</Suspense>
          </Garde>
        </ContenuContext>
      ) : null}
    </>
  )
}
