import { useEffect, useRef, useState } from 'react'
import { m, useInView } from 'motion/react'
import useServerStatus from '../hooks/useServerStatus'
import { codeInvitationDiscord, useLien, useReglages, useSection } from '../content/contexte'
import type { Contenus } from '../content/schemas'
import { iconeContenu } from './iconesContenu'
import { taillesPleinEcran } from '../content/images'
import Image from './Image'

interface StatItem {
  value: number
  decimals: number
  suffix: string
  label: string
  sublabel: string
  Icon: React.ElementType
  color: string
  glow: string
}

/**
 * Nombre de membres du Discord, demandé au serveur du site
 * (/api/public/discord-members, cache de 60 s) : le navigateur ne contacte
 * jamais Discord directement. Indisponible = 0.
 */
function useDiscordMembers(code: string | null) {
  const [count, setCount] = useState(0)
  useEffect(() => {
    if (!code) return
    const ctrl = new AbortController()
    const timeout = setTimeout(() => ctrl.abort(), 15_000)
    fetch('/api/public/discord-members', {
      signal: ctrl.signal,
    })
      .then((r) => r.json())
      .then((d: { members?: unknown }) => setCount(typeof d.members === 'number' ? d.members : 0))
      .catch(() => {})
      .finally(() => clearTimeout(timeout))
    return () => {
      clearTimeout(timeout)
      ctrl.abort()
    }
  }, [code])
  return count
}

function buildStats(
  stats: Contenus['cta']['statistiques'],
  activePlayers: number,
  discordMembers: number,
): StatItem[] {
  return stats.map((st) => ({
    value: st.source === 'joueurs' ? activePlayers : st.source === 'discord' ? discordMembers : st.valeur,
    decimals: 0,
    suffix: st.suffixe,
    label: st.label,
    sublabel: st.sousLabel,
    Icon: iconeContenu(st.icone),
    color: st.couleur,
    glow: st.halo,
  }))
}

function AnimatedCounter({ stat }: { stat: StatItem }) {
  const [count, setCount] = useState(0)
  const ref = useRef<HTMLDivElement>(null)
  const isInView = useInView(ref, { once: true })

  useEffect(() => {
    if (!isInView) return

    const duration = 2200
    const fps = 60
    const steps = Math.round((duration / 1000) * fps)
    let frame = 0
    let rafId: number

    const tick = () => {
      frame++
      const progress = frame / steps
      const eased = 1 - Math.pow(1 - progress, 3)
      const current = stat.value * eased

      setCount(Math.min(current, stat.value))

      if (frame < steps) {
        rafId = requestAnimationFrame(tick)
      } else {
        setCount(stat.value)
      }
    }

    const timeout = setTimeout(() => {
      rafId = requestAnimationFrame(tick)
    }, 200)

    return () => {
      clearTimeout(timeout)
      cancelAnimationFrame(rafId)
    }
  }, [isInView, stat.value])

  const { Icon, color, glow } = stat
  const displayValue =
    stat.decimals > 0
      ? count.toFixed(stat.decimals)
      : Math.round(count).toLocaleString('fr-FR')

  return (
    <div
      ref={ref}
      className="flex flex-col items-center text-center p-6 rounded-2xl bg-white/5 backdrop-blur-xs border border-white/10"
    >
      <div
        className="w-12 h-12 rounded-xl flex items-center justify-center mb-4"
        style={{
          background: glow.replace('0.3', '0.15'),
          boxShadow: `0 0 25px ${glow}`,
        }}
      >
        <Icon size={22} style={{ color }} />
      </div>

      <div
        className="font-bebas text-3xl md:text-4xl font-black mb-1"
        style={{ color, textShadow: `0 0 30px ${glow}` }}
      >
        {displayValue}
        {stat.suffix}
      </div>

      <div className="font-bebas text-sm font-bold text-white/80 tracking-wide">
        {stat.label}
      </div>
      <div className="text-[11px] text-white/35 tracking-wider mt-0.5">
        {stat.sublabel}
      </div>
    </div>
  )
}

export default function CallToAction() {
  const contenu = useSection('cta')
  const reglages = useReglages()
  const resoudre = useLien()
  const ref = useRef<HTMLDivElement>(null)
  const inView = useInView(ref, { once: true })
  const discordMembers = useDiscordMembers(codeInvitationDiscord(reglages.discord))
  const server = useServerStatus()
  const stats = buildStats(contenu.statistiques, server.players, discordMembers)

  return (
    <section
      id="community"
      className="relative min-h-screen flex items-center justify-center overflow-hidden"
    >
      {/* Background image */}
      <div className="absolute inset-0">
        <Image
          valeur={contenu.image}
          sizes={taillesPleinEcran()}
          alt=""
          aria-hidden="true"
          loading="lazy"
          decoding="async"
          className="w-full h-full object-cover"
          style={{ filter: 'brightness(0.25) saturate(0.7)' }}
        />
      </div>

      {/* Overlays */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 80% 60% at 50% 80%, rgba(194,64,9,0.15) 0%, transparent 70%)',
        }}
      />
      <div className="absolute inset-0 bg-dark-bg/40" />

      {/* Top fade from dark-bg into the image */}
      <div className="absolute top-0 inset-x-0 h-32 bg-linear-to-b from-dark-bg to-transparent z-1" />
      {/* Bottom fade from image into dark-bg (footer) */}
      <div className="absolute bottom-0 inset-x-0 h-32 bg-linear-to-t from-dark-bg to-transparent z-1" />

      {/* Content */}
      <div ref={ref} className="relative z-10 text-center px-6 max-w-5xl mx-auto py-24">
        {/* Stats grid */}
        <m.div
          initial="hidden"
          animate={inView ? 'visible' : 'hidden'}
          variants={{
            hidden: {},
            visible: { transition: { staggerChildren: 0.1 } },
          }}
          className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-16"
        >
          {stats.map((stat, i) => (
            <m.div
              key={i}
              variants={{
                hidden: { opacity: 0, y: 30 },
                visible: {
                  opacity: 1,
                  y: 0,
                  transition: { duration: 0.7, ease: [0.22, 1, 0.36, 1] },
                },
              }}
            >
              <AnimatedCounter stat={stat} />
            </m.div>
          ))}
        </m.div>

        {/* Eyebrow */}
        <m.p
          initial={{ opacity: 0, y: 20 }}
          animate={inView ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.7, delay: 0.5 }}
          className="font-bebas text-[10px] tracking-[0.5em] text-gold/55 uppercase mb-6"
        >
          {contenu.surtitre}
        </m.p>

        {/* Title */}
        <m.h2
          initial={{ opacity: 0, y: 30 }}
          animate={inView ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.7, delay: 0.6 }}
          className="font-bebas text-5xl md:text-7xl font-black text-white tracking-tight leading-none mb-6"
        >
          {contenu.titre}
          <br />
          <span
            className="text-crimson"
            style={{ textShadow: '0 0 60px rgba(194,64,9,0.6)' }}
          >
            {contenu.titreAccent}
          </span>
        </m.h2>

        {/* Subtitle */}
        <m.p
          initial={{ opacity: 0, y: 20 }}
          animate={inView ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.7, delay: 0.7 }}
          className="text-white/45 text-sm md:text-base leading-relaxed md:leading-6 max-w-lg mx-auto mb-10"
        >
          {contenu.texte}
        </m.p>

        {/* CTA Buttons */}
        <m.div
          initial={{ opacity: 0, y: 20 }}
          animate={inView ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.7, delay: 0.85 }}
          className="flex flex-col sm:flex-row justify-center gap-4 mb-16"
        >
          <a
            href={resoudre(contenu.boutonJouerHref)}
            className="inline-flex items-center justify-center px-8 py-4 rounded-xl bg-crimson text-white font-bold tracking-[0.18em] text-[11px] hover:bg-crimson-light transition-all duration-300 shadow-[0_0_30px_rgba(194,64,9,0.4)] hover:shadow-[0_0_50px_rgba(194,64,9,0.6)]"
          >
            {contenu.boutonJouerLabel}
          </a>
          <a
            href={resoudre(contenu.boutonDiscordHref)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center px-8 py-4 rounded-xl text-white font-bold tracking-[0.18em] text-[11px] transition-all duration-300"
            style={{
              background: 'rgba(88,101,242,0.15)',
              border: '1px solid rgba(88,101,242,0.35)',
            }}
          >
            {contenu.boutonDiscordLabel}
          </a>
        </m.div>

        {/* Partner */}
        <m.div
          initial={{ opacity: 0 }}
          animate={inView ? { opacity: 1 } : {}}
          transition={{ duration: 0.7, delay: 1 }}
          className="flex items-center justify-center gap-1.5"
        >
          <span className="text-white/20 text-xs tracking-wider">
            {contenu.hebergeLabel}
          </span>
          <a
            href={reglages.hebergeur.url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-white/35 text-xs font-bold tracking-wider hover:text-white/55 transition-colors duration-300"
          >
            {reglages.hebergeur.nom}
          </a>
        </m.div>
      </div>
    </section>
  )
}
