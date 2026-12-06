import LegalLayout from './LegalLayout'
import { useReglages, useSection } from '../content/contexte'
import { LegalContent, remplacerVariables, variablesLegales } from '../lib/legalRenderer'

export type ClePageLegale = 'cgu' | 'mentions-legales' | 'confidentialite'

/** Page légale (CGU, mentions, confidentialité) éditée dans l'administration. */
export default function PageLegale({ cle, chemin }: { cle: ClePageLegale; chemin: string }) {
  const page = useSection(cle)
  const variables = variablesLegales(useReglages())
  const t = (texte: string) => remplacerVariables(texte, variables)
  return (
    <LegalLayout title={t(page.titre)} description={t(page.description)} canonicalPath={chemin}>
      {page.miseAJour ? <p className="text-white/40 text-xs">{t(page.miseAJour)}</p> : null}
      <LegalContent document={page.document} variables={variables} />
    </LegalLayout>
  )
}
