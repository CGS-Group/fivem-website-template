import { useEffect } from 'react'
import { Link } from 'react-router'
import { ArrowLeft } from '../components/icons'
import Footer from '../components/Footer'
import { useSiteUrl } from '../config'
import { useReglages } from '../content/contexte'

interface LegalLayoutProps {
  title: string
  description: string
  canonicalPath: string
  children: React.ReactNode
}

export default function LegalLayout({ title, description, canonicalPath, children }: LegalLayoutProps) {
  const siteUrl = useSiteUrl()
  const { nom } = useReglages()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [])

  return (
    <div className="min-h-screen bg-dark-bg text-white">
      <>
        <title>{`${title} — ${nom}`}</title>
        <meta name="description" content={description} />
        <link rel="canonical" href={`${siteUrl}${canonicalPath}`} />
        <meta name="robots" content="noindex, follow" />
        <meta name="theme-color" content="#0A0A0B" />
      </>

      {/* Header */}
      <header className="fixed top-0 left-0 right-0 z-50 bg-dark-bg/80 backdrop-blur-md border-b border-white/5">
        <div className="max-w-3xl mx-auto px-6 h-16 flex items-center">
          <Link
            to="/"
            className="flex items-center gap-2 text-white/50 hover:text-white transition-colors duration-200 text-sm font-dm"
          >
            <ArrowLeft size={16} />
            Retour à l'accueil
          </Link>
        </div>
      </header>

      {/* Content */}
      <main id="contenu" className="pt-32 pb-20">
        <div className="max-w-3xl mx-auto px-6">
          {/* Page title */}
          <h1 className="font-bebas text-4xl md:text-5xl tracking-wide text-white mb-2">
            {title}
          </h1>
          <div className="w-12 h-0.5 bg-crimson mb-10" />

          {/* Legal content */}
          <div className="space-y-8 text-white/60 font-dm text-sm leading-relaxed">
            {children}
          </div>
        </div>
      </main>

      <Footer />
    </div>
  )
}
