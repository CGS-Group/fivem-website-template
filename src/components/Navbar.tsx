import { useState } from 'react'
import { m, AnimatePresence } from 'motion/react'
import { Menu, X } from './icons'
import { useLien, useReglages, useSection } from '../content/contexte'
import Image from './Image'

export default function Navbar() {
  const contenu = useSection('navbar')
  const reglages = useReglages()
  const resoudre = useLien()
  const navLinks = contenu.liens
  const boutonHref = resoudre(contenu.boutonHref)
  const [mobileOpen, setMobileOpen] = useState(false)

  const handleNavClick = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    e.preventDefault()
    setMobileOpen(false)
    const el = document.querySelector(href)
    if (el) el.scrollIntoView({ behavior: 'smooth' })
  }

  return (
    <m.header
      initial={{ y: -100, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1], delay: 0.3 }}
      className="fixed top-0 left-0 right-0 z-50 bg-transparent"
    >
      <nav className="max-w-7xl mx-auto px-6 lg:px-10 flex items-center justify-between h-20">
        {/* Logo */}
        <a
          href="#hero"
          onClick={(e) => handleNavClick(e, '#hero')}
          className="shrink-0"
        >
          <Image
            valeur={reglages.logo}
            sizes="40px"
            alt={reglages.nom}
            className="h-10 w-auto transition-all duration-300 hover:opacity-80 hover:scale-105"
          />
        </a>

        {/* Desktop Nav */}
        <ul className="hidden md:flex items-center gap-8">
          {navLinks.map((link, i) => (
            <li key={i}>
              <a
                href={link.href}
                onClick={(e) => handleNavClick(e, link.href)}
                className="relative text-[11px] font-semibold text-white/55 hover:text-white transition-colors duration-200 tracking-[0.15em] uppercase group"
              >
                {link.label}
                <span className="absolute -bottom-1 left-0 w-0 h-px bg-linear-to-r from-crimson to-crimson-light group-hover:w-full transition-all duration-300" />
              </a>
            </li>
          ))}
        </ul>

        {/* CTA Buttons */}
        <div className="hidden md:flex items-center gap-3">
          <a
            href={boutonHref}
            className="flex items-center gap-2 px-5 py-2 rounded-lg bg-crimson text-white text-[11px] font-bold hover:bg-crimson-light transition-all duration-200 tracking-[0.15em] shadow-[0_0_20px_rgba(194,64,9,0.35)] hover:shadow-[0_0_35px_rgba(194,64,9,0.55)]"
          >
            {contenu.boutonLabel}
          </a>
        </div>

        {/* Mobile Toggle */}
        <button
          className="md:hidden text-white p-2 rounded-lg hover:bg-white/10 transition-colors"
          onClick={() => setMobileOpen(!mobileOpen)}
          aria-label="Toggle menu"
        >
          {mobileOpen ? <X size={22} /> : <Menu size={22} />}
        </button>
      </nav>

      {/* Mobile Menu */}
      <AnimatePresence>
        {mobileOpen && (
          <m.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25, ease: 'easeInOut' }}
            className="md:hidden fixed inset-x-0 top-20 bottom-0 z-40 bg-dark-bg border-t overflow-y-auto"
          >
            <div className="px-6 py-6 flex flex-col gap-1">
              {navLinks.map((link, i) => (
                <a
                  key={i}
                  href={link.href}
                  onClick={(e) => handleNavClick(e, link.href)}
                  className="text-white/65 hover:text-white text-sm font-semibold py-3 border-b border-white/5 tracking-wider uppercase transition-colors"
                >
                  {link.label}
                </a>
              ))}
              <div className="flex flex-col gap-3 mt-6">
                <a
                  href={boutonHref}
                  className="text-center px-5 py-3 rounded-xl bg-crimson text-white font-bold tracking-widest shadow-[0_0_20px_rgba(194,64,9,0.4)]"
                >
                  {contenu.boutonLabelMobile}
                </a>
              </div>
            </div>
          </m.div>
        )}
      </AnimatePresence>
    </m.header>
  )
}
