import { useRef } from 'react'
import { m, useInView, type Variants } from 'motion/react'
import { useSection } from '../content/contexte'
import { iconeContenu } from './iconesContenu'

const containerVariants: Variants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.1 } },
}

const cardVariants: Variants = {
  hidden: { opacity: 0, y: 40 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.7, ease: [0.22, 1, 0.36, 1] },
  },
}

export default function Features() {
  const contenu = useSection('features')
  const features = contenu.elements.map((e) => ({
    icon: iconeContenu(e.icone),
    title: e.titre,
    description: e.description,
    color: e.couleur,
    glow: e.halo,
    border: e.bordure,
  }))
  const ref = useRef<HTMLDivElement>(null)
  const isInView = useInView(ref, { once: true, margin: '-80px' })

  return (
    <section id="features" className="relative z-30 -mt-8 pb-16 px-6">
      <div className="max-w-6xl mx-auto">
        <h2 className="sr-only">
          {contenu.titreAccessible}
        </h2>
        <m.div
          ref={ref}
          variants={containerVariants}
          initial="hidden"
          animate={isInView ? 'visible' : 'hidden'}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
        >
          {features.map((feature, i) => {
            const Icon = feature.icon
            return (
              <m.div
                key={i}
                variants={cardVariants}
                whileHover={{ y: -6, transition: { duration: 0.3 } }}
                className="group relative rounded-2xl p-6 overflow-hidden cursor-default"
                style={{
                  background: 'rgba(255,255,255,0.04)',
                  backdropFilter: 'blur(16px)',
                  WebkitBackdropFilter: 'blur(16px)',
                  border: `1px solid rgba(255,255,255,0.08)`,
                  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.06), 0 8px 32px rgba(0,0,0,0.4)',
                }}
              >
                {/* Hover glow */}
                <div
                  className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none rounded-2xl"
                  style={{ background: `radial-gradient(circle at 50% 0%, ${feature.glow} 0%, transparent 70%)` }}
                />

                {/* Icon */}
                <div
                  className="relative z-10 w-11 h-11 rounded-xl flex items-center justify-center mb-5"
                  style={{
                    background: `${feature.glow.replace('0.25', '0.15').replace('0.2', '0.12')}`,
                    border: `1px solid ${feature.border}`,
                    boxShadow: `0 0 20px ${feature.glow}`,
                  }}
                >
                  <Icon size={20} style={{ color: feature.color }} />
                </div>

                {/* Text */}
                <h3 className="relative z-10 font-bebas font-bold text-sm text-white mb-2 tracking-wide">
                  {feature.title}
                </h3>
                <p className="relative z-10 text-white/45 text-[13px] leading-relaxed">
                  {feature.description}
                </p>

                {/* Bottom glow line on hover */}
                <div
                  className="absolute bottom-0 left-4 right-4 h-px opacity-0 group-hover:opacity-100 transition-opacity duration-500"
                  style={{ background: `linear-gradient(90deg, transparent, ${feature.color}60, transparent)` }}
                />
              </m.div>
            )
          })}
        </m.div>
      </div>
    </section>
  )
}
