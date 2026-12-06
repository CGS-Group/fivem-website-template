import { m, AnimatePresence } from 'motion/react'
import { ArrowRight } from './icons'
import useCarousel from '../hooks/useCarousel'
import { useLien, useSection } from '../content/contexte'
import { taillesPleinEcran } from '../content/images'
import Image from './Image'

interface CarouselSlide {
  id: string
  number: string
  tab: string
  subtitle: string
  title: string
  body: string
  /** Valeur d'image du contenu (cf. src/content/images.ts). */
  image: string
  accent: string
}

interface CarouselSectionProps {
  id: string
  slides: CarouselSlide[]
  eyebrow: string
  heading: [string, string]
  ctaText: string
  ctaHref: string
  inverted?: boolean
}

function CarouselSection({
  id,
  slides,
  eyebrow,
  heading,
  ctaText,
  ctaHref,
  inverted = false,
}: CarouselSectionProps) {
  const { activeIndex, progress, setPaused, goTo } = useCarousel(slides.length)
  const active = slides[activeIndex]

  const gradientDir = inverted ? 'to left' : 'to right'
  const glowPos = inverted ? '100% 50%' : '0% 50%'
  const barSide = inverted ? 'right-0' : 'left-0'
  const numberAlign = inverted ? 'justify-start text-left' : 'justify-end text-right'
  const titleAlign = inverted ? 'lg:text-right' : ''

  return (
    <section
      id={id}
      className="relative overflow-hidden"
      style={{ minHeight: '100vh' }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {/* Background images */}
      <div className="absolute inset-0">
        {slides.map((sl, i) => (
          <m.div
            key={sl.id}
            className="absolute inset-0"
            animate={{ opacity: i === activeIndex ? 1 : 0 }}
            transition={{ duration: 1.2, ease: 'easeInOut' }}
          >
            <Image
              valeur={sl.image}
              sizes={taillesPleinEcran()}
              alt={sl.title}
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover object-center"
              style={{ filter: 'brightness(0.35) saturate(0.8)' }}
            />
          </m.div>
        ))}

        <div
          className="absolute inset-0"
          style={{
            background: `linear-gradient(${gradientDir}, rgba(10,10,11,0.97) 0%, rgba(10,10,11,0.85) 40%, rgba(10,10,11,0.3) 70%, rgba(10,10,11,0.05) 100%)`,
          }}
        />
        <div className="absolute inset-x-0 top-0 h-32 bg-linear-to-b from-dark-bg to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-32 bg-linear-to-t from-dark-bg to-transparent" />
      </div>

      {/* Accent glow */}
      <m.div
        key={active.id + '-glow'}
        animate={{ opacity: 1 }}
        initial={{ opacity: 0 }}
        transition={{ duration: 1 }}
        className="absolute inset-0 pointer-events-none"
        style={{
          background: `radial-gradient(ellipse 50% 60% at ${glowPos}, ${active.accent}15 0%, transparent 70%)`,
        }}
      />

      {/* Content */}
      <div className="relative z-10 max-w-7xl mx-auto px-6 lg:px-10 py-28 flex flex-col justify-center min-h-screen">

        {/* Section eyebrow */}
        <m.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.7 }}
          className={`mb-14 ${titleAlign}`}
        >
          <p className="font-bebas text-xs tracking-[0.5em] text-gold/50 uppercase mb-3">
            {eyebrow}
          </p>
          <h2 className="font-bebas text-5xl md:text-7xl text-white leading-none tracking-wide">
            {heading[0]}
            <br />
            <span className="text-crimson" style={{ textShadow: '0 0 40px rgba(232,130,12,0.6)' }}>
              {heading[1]}
            </span>
          </h2>
        </m.div>

        {/* Two-column layout */}
        <div className={`grid grid-cols-1 lg:grid-cols-2 gap-12 items-start ${inverted ? 'lg:direction-rtl' : ''}`}>

          {/* Number overlay (shows first on inverted layout) */}
          {inverted && (
            <NumberOverlay active={active} align={numberAlign} />
          )}

          {/* Tabs + active text */}
          <div className={inverted ? 'lg:direction-ltr' : ''}>
            <div className="flex flex-col gap-1 mb-10">
              {slides.map((sl, i) => (
                <button
                  key={sl.id}
                  onClick={() => goTo(i)}
                  className="group relative flex items-center gap-4 py-3 px-4 rounded-lg text-left transition-all duration-300 overflow-hidden"
                  style={{
                    background: i === activeIndex ? 'rgba(255,255,255,0.06)' : 'transparent',
                  }}
                >
                  <div
                    className={`absolute ${barSide} top-2 bottom-2 w-0.5 rounded-full transition-all duration-500`}
                    style={{
                      background: i === activeIndex ? active.accent : 'transparent',
                      boxShadow: i === activeIndex ? `0 0 8px ${active.accent}` : 'none',
                    }}
                  />
                  <span
                    className="font-bebas text-2xl transition-all duration-300 shrink-0 w-8"
                    style={{ color: i === activeIndex ? active.accent : 'rgba(255,255,255,0.25)' }}
                  >
                    {sl.number}
                  </span>
                  <span
                    className="font-dm font-semibold text-sm tracking-wider transition-colors duration-300"
                    style={{ color: i === activeIndex ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.35)' }}
                  >
                    {sl.tab}
                  </span>
                  {i === activeIndex && (
                    <div
                      className="ml-auto flex-1 max-w-[80px] h-px bg-white/10 rounded-full overflow-hidden"
                      role="progressbar"
                      aria-label={`Progression de l'onglet ${sl.tab}`}
                      aria-valuenow={Math.round(progress)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                    >
                      <m.div
                        className="h-full rounded-full"
                        style={{ background: active.accent, width: `${progress}%` }}
                      />
                    </div>
                  )}
                </button>
              ))}
            </div>

            <AnimatePresence mode="wait">
              <m.div
                key={active.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
              >
                <p className="font-bebas text-xs tracking-[0.35em] uppercase mb-3" style={{ color: active.accent }}>
                  {active.subtitle}
                </p>
                <h3 className="font-bebas text-3xl md:text-4xl text-white leading-none md:leading-10 tracking-wide mb-5">
                  {active.title}
                </h3>
                <p className="font-dm text-white/55 text-[14px] leading-[1.85] mb-8 max-w-md">
                  {active.body}
                </p>
                <a
                  href={ctaHref}
                  className="inline-flex items-center gap-3 font-dm font-bold text-xs tracking-[0.2em] transition-all duration-300 group"
                  style={{ color: active.accent }}
                >
                  {ctaText}
                  <span
                    className="flex items-center justify-center w-7 h-7 rounded-full border transition-all duration-300 group-hover:scale-110 group-hover:translate-x-1"
                    style={{ borderColor: active.accent, color: active.accent }}
                  >
                    <ArrowRight size={13} />
                  </span>
                </a>
              </m.div>
            </AnimatePresence>
          </div>

          {/* Number overlay (shows second on normal layout) */}
          {!inverted && (
            <NumberOverlay active={active} align={numberAlign} />
          )}
        </div>
      </div>
    </section>
  )
}

function NumberOverlay({ active, align }: { active: CarouselSlide; align: string }) {
  return (
    <div className={`hidden lg:flex items-center ${align} pointer-events-none select-none`}>
      <AnimatePresence mode="wait">
        <m.div
          key={active.id + '-num'}
          initial={{ opacity: 0, scale: 1.15, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.9 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          className={align.includes('text-right') ? 'text-right' : 'text-left'}
        >
          <div
            className="font-bebas leading-none"
            style={{
              fontSize: 'clamp(8rem, 18vw, 18rem)',
              color: 'transparent',
              WebkitTextStroke: `2px ${active.accent}40`,
              textShadow: `0 0 80px ${active.accent}20`,
            }}
          >
            {active.number}
          </div>
          <div
            className="font-bebas text-2xl tracking-[0.3em] uppercase -mt-4"
            style={{ color: `${active.accent}60` }}
          >
            {active.tab}
          </div>
        </m.div>
      </AnimatePresence>
    </div>
  )
}

/**
 * Section en carrousel alimentée par le contenu (Lore, LegalIllegal,
 * Activities) : numéros des onglets calculés (01, 02…).
 */
export function CarrouselContenu({
  cle,
  id,
  inverted,
}: {
  cle: 'lore' | 'legal-illegal' | 'activities'
  id: string
  inverted?: boolean
}) {
  const contenu = useSection(cle)
  const resoudre = useLien()
  const slides: CarouselSlide[] = contenu.onglets.map((o, i) => ({
    id: String(i),
    number: String(i + 1).padStart(2, '0'),
    tab: o.onglet,
    title: o.titre,
    subtitle: o.surtitre,
    body: o.texte,
    image: o.image,
    accent: o.accent,
  }))
  return (
    <CarouselSection
      id={id}
      slides={slides}
      eyebrow={contenu.surtitre}
      heading={[contenu.titre, contenu.titreAccent]}
      ctaText={contenu.boutonLabel}
      ctaHref={resoudre(contenu.boutonHref)}
      inverted={inverted}
    />
  )
}
