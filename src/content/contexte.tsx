// Contenu du site côté React. Le serveur place dans les données de la page
// (src/app-data.ts) les réglages et les sections nécessaires à la page
// demandée : contenu publié depuis l'administration, sinon contenu par
// défaut. Lors d'une navigation côté client vers une page dont le contenu
// n'est pas encore là, il est demandé à /api/public/contenu (Suspense).
import { createContext, use, useContext } from 'react'
import type { CleContenu, Contenus, Reglages } from './schemas'
import { useFivemJoinUrl } from '../config'

export type CleSection = Exclude<CleContenu, 'reglages'>

export interface ContenuPage {
  reglages: Reglages
  sections: Partial<{ [K in CleSection]: Contenus[K] }>
}

type Chargeur = (cles: CleSection[]) => Promise<ContenuPage['sections']>

export class MagasinContenu {
  private enCours = new Map<string, Promise<void>>()

  constructor(
    private contenu: ContenuPage,
    private readonly chargeur?: Chargeur,
  ) {}

  get reglages(): Reglages {
    return this.contenu.reglages
  }

  lire<K extends CleSection>(cle: K): Contenus[K] | undefined {
    return this.contenu.sections[cle] as Contenus[K] | undefined
  }

  /** Promesse (mémorisée) du chargement des sections absentes ; null si tout est là. */
  charger(cles: readonly CleSection[]): Promise<void> | null {
    const manquantes = cles.filter((c) => !this.contenu.sections[c])
    if (manquantes.length === 0) return null
    if (!this.chargeur) throw new Error(`Contenu absent : ${manquantes.join(', ')}`)
    const cle = manquantes.join(',')
    let p = this.enCours.get(cle)
    if (!p) {
      p = this.chargeur(manquantes).then((sections) => {
        this.contenu = { ...this.contenu, sections: { ...this.contenu.sections, ...sections } }
      })
      this.enCours.set(cle, p)
    }
    return p
  }
}

/** Chargement depuis l'API publique (navigateur). */
export const chargeurApi: Chargeur = async (cles) => {
  const res = await fetch(`/api/public/contenu?cles=${cles.join(',')}`, { credentials: 'same-origin' })
  if (!res.ok) throw new Error(`Contenu indisponible (${res.status})`)
  return ((await res.json()) as { sections: ContenuPage['sections'] }).sections
}

export const ContenuContext = createContext<MagasinContenu | null>(null)

function useMagasin(): MagasinContenu {
  const m = useContext(ContenuContext)
  if (!m) throw new Error('ContenuContext absent')
  return m
}

export function useReglages(): Reglages {
  return useMagasin().reglages
}

/** Précharge plusieurs sections d'un coup (une seule requête). */
export function useSections(cles: readonly CleSection[]): void {
  const p = useMagasin().charger(cles)
  if (p) use(p)
}

export function useSection<K extends CleSection>(cle: K): Contenus[K] {
  const m = useMagasin()
  const p = m.charger([cle])
  if (p) use(p)
  return m.lire(cle)!
}

/** Résout un lien du contenu (« @discord », « @jouer » ou adresse). */
export function useLien(): (href: string) => string {
  const { discord } = useReglages()
  const jouer = useFivemJoinUrl()
  return (href) => (href === '@discord' ? discord : href === '@jouer' ? jouer : href)
}

/** Code d'invitation Discord tiré du lien (cf. ./discord.ts). */
export { codeInvitationDiscord } from './discord'

