import { useRef } from 'react'
import { m, useInView } from 'motion/react'

import { useSection } from '../content/contexte'
import Image from './Image'

interface EventCard {
  title: string
  /** Valeur d'image du contenu (cf. src/content/images.ts). */
  image: string
  category: string
  categoryColor: string
}

function Card({ card }: { card: EventCard }) {
  return (
    <div
      className="group relative shrink-0 rounded-xl overflow-hidden cursor-pointer"
      style={{ width: 320, aspectRatio: '16/10' }}
    >
      {/* Carte de 320 × 200 px, image 16:9 en object-cover : 356 px de large. */}
      <Image
        valeur={card.image}
        sizes="356px"
        alt={card.title}
        loading="lazy"
        className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110"
      />
      {/* Overlay */}
      <div className="absolute inset-0 bg-linear-to-t from-black/80 via-black/20 to-transparent" />
      {/* Content */}
      <div className="absolute bottom-0 left-0 right-0 p-4">
        <div className="flex items-center gap-2 mb-1.5">
          <span
            className="text-[10px] font-bold tracking-wider px-2 py-0.5 rounded-full uppercase"
            style={{
              background: `${card.categoryColor}20`,
              color: card.categoryColor,
              border: `1px solid ${card.categoryColor}30`,
            }}
          >
            {card.category}
          </span>
        </div>
        <h3 className="font-bebas text-lg text-white tracking-wide leading-tight">
          {card.title}
        </h3>
      </div>
    </div>
  )
}

function MarqueeRow({ cards, direction }: { cards: EventCard[]; direction: 'left' | 'right' }) {
  // Duplicate cards for seamless loop
  const doubled = [...cards, ...cards]

  return (
    <div className="overflow-hidden">
      <div
        className="flex gap-4"
        style={{
          width: 'max-content',
          animation: `marquee-${direction} 40s linear infinite`,
        }}
      >
        {doubled.map((card, i) => (
          <Card key={i} card={card} />
        ))}
      </div>
    </div>
  )
}

export default function Gallery() {
  const contenu = useSection('gallery')
  const versCarte = (c: (typeof contenu.rangee1)[number]): EventCard => ({
    title: c.titre,
    image: c.image,
    category: c.categorie,
    categoryColor: c.couleur,
  })
  const row1 = contenu.rangee1.map(versCarte)
  const row2 = contenu.rangee2.map(versCarte)
  const headerRef = useRef<HTMLDivElement>(null)
  const headerInView = useInView(headerRef, { once: true })

  return (
    <section id="gallery" className="py-24 overflow-hidden group/gallery">

      {/* Header */}
      <m.div
        ref={headerRef}
        initial={{ opacity: 0, y: 30 }}
        animate={headerInView ? { opacity: 1, y: 0 } : {}}
        transition={{ duration: 0.7 }}
        className="text-center mb-14 px-6"
      >
        <p className="font-bebas text-[10px] tracking-[0.5em] text-gold/55 uppercase mb-4">
          {contenu.surtitre}
        </p>
        <h2 className="font-bebas text-3xl md:text-5xl font-black text-white tracking-tight">
          {contenu.titre}
          <br />
          <span className="text-crimson" style={{ textShadow: '0 0 40px rgba(232,130,12,0.5)' }}>
            {contenu.titreAccent}
          </span>
        </h2>
      </m.div>

      {/* Marquee rows */}
      <div className="flex flex-col gap-4 group-hover/gallery:[&_div[style*='animation']]:[animation-play-state:paused]">
        <MarqueeRow cards={row1} direction="right" />
        <MarqueeRow cards={row2} direction="left" />
      </div>

      {/* CSS Keyframes */}
      <style>{`
        @keyframes marquee-right {
          0% { transform: translateX(0); }
          100% { transform: translateX(-50%); }
        }
        @keyframes marquee-left {
          0% { transform: translateX(-50%); }
          100% { transform: translateX(0); }
        }
        .group\\/gallery:hover div[style*="animation"] {
          animation-play-state: paused !important;
        }
      `}</style>
    </section>
  )
}
