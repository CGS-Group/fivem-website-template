import { useContext } from 'react'
import { Link } from 'react-router'
import { ArrowLeft } from '../components/icons'
import { SsrStatusContext } from '../ssr-context'
import { useReglages } from '../content/contexte'

export default function NotFound() {
  // Rendu serveur : la réponse part avec le statut 404.
  const ssr = useContext(SsrStatusContext)
  const { nom } = useReglages()
  if (ssr) ssr.status = 404

  return (
    <div id="contenu" className="min-h-screen bg-dark-bg text-white flex items-center justify-center">
      <>
        <title>{`404 — ${nom}`}</title>
        <meta name="robots" content="noindex" />
      </>
      <div className="text-center px-6">
        <p className="font-bebas text-[10rem] leading-none text-crimson/20">404</p>
        <h1 className="font-bebas text-3xl tracking-wide text-white/90 -mt-6 mb-3">
          Page introuvable
        </h1>
        <p className="text-white/40 text-sm mb-8 max-w-xs mx-auto">
          Cette page n'existe pas ou a été déplacée.
        </p>
        <Link
          to="/"
          className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-crimson text-white text-sm font-semibold tracking-wider hover:bg-crimson-light transition-all duration-300"
        >
          <ArrowLeft size={16} />
          Retour à l'accueil
        </Link>
      </div>
    </div>
  )
}
