import { preload } from 'react-dom'
import { m, type Variants } from 'motion/react'
import { MessageSquare, Play, ChevronDown } from './icons'
import useServerStatus from '../hooks/useServerStatus'
import { useLien, useReglages, useSection } from '../content/contexte'
import { sourcesImage, taillesPleinEcran, type SourcesImage } from '../content/images'
import Image from './Image'

const fadeUp: Variants = {
  hidden: { opacity: 0, y: 50 },
  visible: (delay: number) => ({
    opacity: 1,
    y: 0,
    transition: { duration: 0.9, ease: [0.22, 1, 0.36, 1], delay },
  }),
}

// Logo : h-20, md:h-28, lg:h-36.
const TAILLES_LOGO = '(min-width: 1024px) 144px, (min-width: 768px) 112px, 80px'

/** Précharge (priorité haute) la variante AVIF d'une image visible dès l'arrivée. */
function prechargerImage(s: SourcesImage, tailles: string) {
  if (s.avif) preload(s.src, { as: 'image', imageSrcSet: s.avif, imageSizes: tailles, type: 'image/avif', fetchPriority: 'high' })
  else if (s.webp) preload(s.src, { as: 'image', imageSrcSet: s.webp, imageSizes: tailles, fetchPriority: 'high' })
  else if (s.src) preload(s.src, { as: 'image', fetchPriority: 'high' })
}

export default function Hero() {
  const contenu = useSection('hero')
  const reglages = useReglages()
  const resoudre = useLien()
  const server = useServerStatus()
  const fond = sourcesImage(contenu.image)
  const taillesFond = taillesPleinEcran(fond.largeur, fond.hauteur)
  // Logo et fond : les plus grands éléments de l'écran d'arrivée (LCP).
  prechargerImage(sourcesImage(reglages.logo), TAILLES_LOGO)
  prechargerImage(fond, taillesFond)

  return (
    <section id="hero" className="relative h-screen w-full overflow-hidden flex flex-col items-center justify-center">

      {/* ─── Background ─────────────────────────────────── */}
      <div className="absolute inset-0 z-0">
        <picture>
          {fond.avif && <source type="image/avif" srcSet={fond.avif} sizes={taillesFond} />}
          {fond.webp && <source type="image/webp" srcSet={fond.webp} sizes={taillesFond} />}
          <img
            src={fond.src}
            alt=""
            aria-hidden="true"
            fetchPriority="high"
            decoding="async"
            width={1920}
            height={1080}
            className="w-full h-full object-cover object-center"
            style={{ filter: 'brightness(0.5) saturate(0.85)' }}
          />
        </picture>
        {/* Cinematic gradient stack */}
        <div className="absolute inset-0 bg-linear-to-t from-dark-bg via-black/20 to-black/40" />
        <div className="absolute inset-0 bg-linear-to-r from-black/30 via-transparent to-black/30" />
        {/* Crimson floor glow */}
        <div
          className="absolute inset-0"
          style={{
            background: 'radial-gradient(ellipse 70% 40% at 50% 110%, rgba(194,64,9,0.18) 0%, transparent 70%)',
          }}
        />
      </div>

      {/* ─── Center Content ──────────────────────────────── */}
      <div className="relative z-20 flex flex-col items-center text-center px-6 pointer-events-none">

        {/* Logo */}
        <m.div
          custom={0}
          variants={fadeUp}
          initial="hidden"
          animate="visible"
          className="mb-6"
        >
          <Image
            valeur={reglages.logo}
            sizes={TAILLES_LOGO}
            fetchPriority="high"
            alt={contenu.logoAlt}
            width={600}
            height={600}
            className="h-20 md:h-28 lg:h-36 w-auto mx-auto"
            style={{ filter: 'drop-shadow(0 0 50px rgba(194,64,9,0.45)) drop-shadow(0 0 100px rgba(194,64,9,0.3))' }}
          />
        </m.div>

        {/* Eyebrow */}
        <m.p
          custom={0.15}
          variants={fadeUp}
          initial="hidden"
          animate="visible"
          className="font-bebas text-sm tracking-[0.45em] text-gold/70 uppercase mb-3"
        >
          {contenu.surtitre}
        </m.p>

        {/* Headline */}
        <m.h1
          custom={0.3}
          variants={fadeUp}
          initial="hidden"
          animate="visible"
          className="font-bebas text-6xl md:text-8xl lg:text-[9rem] text-white leading-none tracking-wide mb-4"
          style={{ textShadow: '0 0 120px rgba(194,64,9,0.5)' }}
        >
          {contenu.titre}
          <br />
          <span
            className="text-crimson"
            style={{ textShadow: '0 0 60px rgba(194,64,9,1), 0 0 120px rgba(194,64,9,0.5)' }}
          >
            {contenu.titreAccent}
          </span>
        </m.h1>

        {/* Subline */}
        <m.p
          custom={0.45}
          variants={fadeUp}
          initial="hidden"
          animate="visible"
          className="font-dm text-white/50 text-sm md:text-base max-w-xl font-light tracking-wide mb-10"
        >
          {contenu.sousTitre}
          {contenu.sousTitreSuite ? (
            <>
              <br className="hidden md:block" />
              {` ${contenu.sousTitreSuite}`}
            </>
          ) : null}
        </m.p>

        {/* CTA Buttons */}
        <m.div
          custom={0.6}
          variants={fadeUp}
          initial="hidden"
          animate="visible"
          className="flex flex-col sm:flex-row items-center gap-4 pointer-events-auto"
        >
          {/* Discord */}
          <a
            href={resoudre(contenu.boutonDiscordHref)}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex items-center justify-center gap-3 w-56 h-14 rounded-full backdrop-blur-xs border border-white/15 text-white font-dm font-semibold tracking-widest text-xs hover:bg-white/15 hover:border-white/30 transition-all duration-300"
          >
            <span className="flex items-center justify-center w-8 h-8 rounded-full bg-[#5865F2] shadow-[0_0_20px_rgba(88,101,242,0.7)] group-hover:scale-110 group-hover:shadow-[0_0_35px_rgba(88,101,242,0.9)] transition-all duration-300">
              <MessageSquare size={13} fill="white" />
            </span>
            {contenu.boutonDiscordLabel}
          </a>

          {/* Join */}
          <a
            href={resoudre(contenu.boutonJouerHref)}
            className="group flex items-center justify-center gap-3 w-56 h-14 rounded-full bg-crimson text-white font-dm font-bold tracking-[0.18em] text-xs hover:bg-crimson-light transition-all duration-300 shadow-[0_0_30px_rgba(194,64,9,0.5)] hover:shadow-[0_0_60px_rgba(194,64,9,0.7)]"
          >
            <span className="flex items-center justify-center w-8 h-8 rounded-full bg-white/20 group-hover:scale-110 transition-all duration-300">
              <Play size={13} fill="white" />
            </span>
            {contenu.boutonJouerLabel}
          </a>
        </m.div>

        {/* Server status */}
        <m.div
          custom={0.75}
          variants={fadeUp}
          initial="hidden"
          animate="visible"
          className="flex items-center gap-2 mt-6 px-4 py-2 rounded-full bg-white/6 border border-white/10 backdrop-blur-xs pointer-events-auto"
        >
          <div
            className={`w-2 h-2 rounded-full ${
              server.online
                ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.6)]'
                : 'bg-red-400 shadow-[0_0_8px_rgba(248,113,113,0.6)]'
            }`}
          />
          <span className="text-white/40 text-xs font-dm tracking-wider">
            {server.online ? (
              <>
                <span className="text-white/70 font-semibold">{server.players}</span>
                <span className="text-white/30">/{server.maxPlayers}</span>
                {' '}{contenu.statutEnLigne}
              </>
            ) : (
              contenu.statutHorsLigne
            )}
          </span>
        </m.div>
      </div>

      {/* ─── Scroll indicator ────────────────────────────── */}
      <m.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 2, duration: 0.8 }}
        className="absolute bottom-8 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1.5 text-white/25 pointer-events-none"
      >
        <span className="font-bebas text-xs tracking-[0.4em] uppercase">{contenu.defiler}</span>
        <m.div
          animate={{ y: [0, 7, 0] }}
          transition={{ repeat: Infinity, duration: 2.2, ease: 'easeInOut' }}
        >
          <ChevronDown size={18} />
        </m.div>
      </m.div>
    </section>
  )
}
