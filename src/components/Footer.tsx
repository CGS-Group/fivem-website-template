import { useRef } from 'react'
import { Link } from 'react-router'
import useServerStatus from '../hooks/useServerStatus'
import { useLien, useReglages, useSection } from '../content/contexte'
import Image from './Image'
import { DISCORD, RESEAUX, type IdReseau } from '../content/reseaux'

/* SVG icon components */
function DiscordIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
      <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.095 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.095 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
    </svg>
  )
}

function TikTokIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1V9.01a6.27 6.27 0 0 0-.79-.05 6.34 6.34 0 0 0-6.34 6.34 6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.34-6.34V9.05a8.27 8.27 0 0 0 4.85 1.56V7.17a4.83 4.83 0 0 1-1.09-.48z" />
    </svg>
  )
}

function InstagramIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
    </svg>
  )
}

function TopServeurIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
    </svg>
  )
}

function YouTubeIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
      <path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31 31 0 0 0 0 12a31 31 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31 31 0 0 0 24 12a31 31 0 0 0-.5-5.8zM9.6 15.6V8.4l6.2 3.6-6.2 3.6z" />
    </svg>
  )
}

function XIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
      <path d="M18.9 1.2h3.7l-8 9.2L24 22.8h-7.4l-5.8-7.6-6.6 7.6H.5l8.6-9.8L0 1.2h7.6l5.2 6.9 6.1-6.9zm-1.3 19.4h2L6.5 3.3H4.3l13.3 17.3z" />
    </svg>
  )
}

function TwitchIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
      <path d="M11.6 11.6V5.7H9.8v5.9h1.8zm4.9 0V5.7h-1.8v5.9h1.8zM4.3 0 0 4.3v15.4h5.1V24l4.3-4.3h3.4L21.4 12V0H4.3zm15.4 11.1-3.4 3.4h-3.5l-3 3v-3H5.1V1.7h14.6v9.4z" />
    </svg>
  )
}

const ICONES_RESEAUX: Record<IdReseau, (p: { size?: number }) => React.JSX.Element> = {
  tiktok: TikTokIcon,
  'top-serveurs': TopServeurIcon,
  instagram: InstagramIcon,
  youtube: YouTubeIcon,
  x: XIcon,
  twitch: TwitchIcon,
}

/** « #rrggbb » → « rgba(r,g,b,a) » (fonds et halos des icônes au survol). */
function rgba(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`
}

interface Social {
  icon: (p: { size?: number }) => React.JSX.Element
  href: string
  label: string
  color: string
  bg: string
  border: string
  glow: string
}

function social(icon: Social['icon'], href: string, label: string, color: string): Social {
  return { icon, href, label, color, bg: rgba(color, 0.15), border: rgba(color, 0.3), glow: rgba(color, 0.25) }
}

/** Invitation Discord puis réseaux des réglages, dans leur ordre. */
function useSocials(): Social[] {
  const reglages = useReglages()
  return [
    social(DiscordIcon, reglages.discord, DISCORD.label, DISCORD.couleur),
    ...reglages.reseaux.flatMap((r) => {
      const def = RESEAUX.find((x) => x.id === r.reseau)
      return def ? [social(ICONES_RESEAUX[def.id], r.url, def.label, def.couleur)] : []
    }),
  ]
}

function SocialIcon({ social }: { social: Social }) {
  const { icon: IconComp, href, label, color, bg, border, glow } = social
  const ref = useRef<HTMLAnchorElement>(null)

  return (
    <a
      ref={ref}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      className="w-8 h-8 rounded-lg flex items-center justify-center text-white/25 transition-all duration-300 hover:-translate-y-0.5"
      style={{
        background: 'rgba(255,255,255,0.03)',
        border: '1px solid rgba(255,255,255,0.06)',
      }}
      onMouseEnter={(e) => {
        const el = e.currentTarget
        el.style.background = bg
        el.style.borderColor = border
        el.style.boxShadow = `0 0 15px ${glow}`
        el.style.color = color
      }}
      onMouseLeave={(e) => {
        const el = e.currentTarget
        el.style.background = 'rgba(255,255,255,0.03)'
        el.style.borderColor = 'rgba(255,255,255,0.06)'
        el.style.boxShadow = 'none'
        el.style.color = ''
      }}
    >
      <IconComp size={14} />
    </a>
  )
}

export default function Footer() {
  const year = new Date().getFullYear()
  const server = useServerStatus()
  const contenu = useSection('footer')
  const reglages = useReglages()
  const resoudre = useLien()
  const socials = useSocials()

  return (
    <footer className="relative border-t border-white/5">
      <div className="max-w-7xl mx-auto px-6 lg:px-10">

        {/* Main row */}
        <div className="grid grid-cols-3 md:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr] gap-x-4 gap-y-8 md:gap-8 lg:gap-12 py-10 lg:py-12">

          {/* Brand — pleine largeur sur mobile, les 3 colonnes de liens
              passent côte à côte en dessous (footer plus compact). */}
          <div className="col-span-3 md:col-span-1">
            <div className="flex items-center gap-2.5 mb-3">
              <Image valeur={reglages.logo} sizes="32px" alt={reglages.nom} loading="lazy" decoding="async" className="h-8 w-auto" />
              <span className="font-bebas text-lg tracking-wider text-white/90">
                {contenu.marque}<span className="text-crimson">{contenu.marqueAccent}</span>
              </span>
            </div>
            <p className="text-white/30 text-[12px] leading-relaxed max-w-[240px] mb-5">
              {contenu.accroche}
            </p>
            {/* Social icons */}
            <div className="flex gap-2">
              {socials.map((social, i) => (
                <SocialIcon key={i} social={social} />
              ))}
            </div>
          </div>

          {contenu.colonnes.map((col, i) => (
            <div key={i}>
              <h3 className="font-bebas text-[11px] font-bold text-white/50 tracking-[0.2em] uppercase mb-4">
                {col.titre}
              </h3>
              <ul className="space-y-2">
                {col.liens.map((link, j) => {
                  const href = resoudre(link.href)
                  return (
                    <li key={j}>
                      {href.startsWith('/') ? (
                        <Link
                          to={href}
                          className="text-[12px] text-white/30 hover:text-white/70 transition-colors duration-200"
                        >
                          {link.label}
                        </Link>
                      ) : (
                        <a
                          href={href}
                          target={href.startsWith('http') ? '_blank' : undefined}
                          rel={href.startsWith('http') ? 'noopener noreferrer' : undefined}
                          className="text-[12px] text-white/30 hover:text-white/70 transition-colors duration-200"
                        >
                          {link.label}
                        </a>
                      )}
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </div>

        {/* Bottom bar */}
        <div className="border-t border-white/5 py-5 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-white/15 text-[11px] tracking-wider">
            © {year}{` ${contenu.copyright}`}
          </p>
          <div className="flex items-center gap-4">
            <span className="text-white/15 text-[11px]">
              {contenu.hebergeLabel}{' '}
              <a
                href={reglages.hebergeur.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-white/25 font-semibold hover:text-white/45 transition-colors duration-300"
              >
                {reglages.hebergeur.nom}
              </a>
            </span>
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/4 border border-white/8">
              <div
                className={`w-1.5 h-1.5 rounded-full ${
                  server.online
                    ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.5)]'
                    : 'bg-red-400 shadow-[0_0_6px_rgba(248,113,113,0.5)]'
                }`}
              />
              <span className="text-white/40 text-[10px] tracking-wider">
                {server.online
                  ? `${server.players}/${server.maxPlayers} ${contenu.statutEnLigne}`
                  : contenu.statutHorsLigne}
              </span>
            </div>
          </div>
        </div>
      </div>
    </footer>
  )
}
