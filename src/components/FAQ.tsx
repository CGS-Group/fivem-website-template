import { useState } from 'react'
import { m, AnimatePresence } from 'motion/react'
import { Plus } from './icons'

import { useSection } from '../content/contexte'

/**
 * Section FAQ — levier SEO/AEO majeur : le contenu Q/R en langage naturel est ce
 * que Google et les IA (ChatGPT, Perplexity, AI Overviews) citent. Les données
 * structurées FAQPage sont produites par le serveur à partir du même contenu
 * (server/jsonld.ts) : le balisage reflète toujours le texte visible.
 */
export default function FAQ() {
  const contenu = useSection('faq')
  const faqs = contenu.questions.map((x) => ({ q: x.question, a: x.reponse }))
  const [open, setOpen] = useState<number | null>(0)

  return (
    <section id="faq" className="relative z-30 py-20 px-6">
      <div className="max-w-3xl mx-auto">
        <p className="font-bebas text-sm tracking-[0.45em] text-crimson/70 uppercase mb-3 text-center">
          {contenu.surtitre}
        </p>
        <h2 className="font-bebas text-4xl md:text-5xl text-white tracking-wide text-center mb-12">
          {contenu.titre}
        </h2>

        <div className="space-y-3">
          {faqs.map((item, i) => {
            const isOpen = open === i
            return (
              <div
                key={i}
                className="rounded-2xl overflow-hidden border"
                style={{ background: 'rgba(255,255,255,0.04)', backdropFilter: 'blur(16px)' }}
              >
                <button
                  type="button"
                  onClick={() => setOpen(isOpen ? null : i)}
                  aria-expanded={isOpen}
                  className="w-full flex items-center justify-between gap-4 px-6 py-5 text-left"
                >
                  <h3 className="font-dm font-semibold text-white text-sm md:text-base">
                    {item.q}
                  </h3>
                  <Plus
                    size={18}
                    className="shrink-0 text-crimson transition-transform duration-300"
                    style={{ transform: isOpen ? 'rotate(45deg)' : 'none' }}
                  />
                </button>
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <m.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                      className="overflow-hidden"
                    >
                      <p className="px-6 pb-5 text-white/55 text-[13px] md:text-sm leading-relaxed md:leading-5">
                        {item.a}
                      </p>
                    </m.div>
                  )}
                </AnimatePresence>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
