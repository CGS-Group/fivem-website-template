// Formulaire généré à partir d'un schéma zod du contenu (src/content/schemas.ts) :
// chaque champ porte ses métadonnées (type, libellé, aide) dans le registre
// `champs`. Les erreurs de validation (client ou serveur) sont affichées sous
// le champ concerné, repéré par son chemin (« onglets.0.titre »).
import { createContext, lazy, Suspense, useContext, useState } from 'react'
import { z } from 'zod'
import { champs, LIENS_SPECIAUX, type MetaChamp } from '../../content/schemas'
import { NOMS_ICONES } from '../../content/icones'
import { ICONES, iconeContenu } from '../../components/iconesContenu'
import { Button, Dialog, Field, ImagePicker, Input, ListEditor, Select, Textarea, cx, type SourcesImages } from '../../ui'
import type { DocTiptap } from '../editeur/EditeurRiche'

// Tiptap n'est chargé que pour les champs de texte riche (pages légales).
const EditeurRiche = lazy(() => import('../editeur/EditeurRiche').then((m) => ({ default: m.EditeurRiche })))

interface ContexteFormulaire {
  erreurs: ReadonlyMap<string, string>
  images: SourcesImages
}

const Contexte = createContext<ContexteFormulaire | null>(null)
const useFormulaire = () => {
  const c = useContext(Contexte)
  if (!c) throw new Error('Formulaire hors contexte')
  return c
}

const ID_LIENS = 'liens-proposes'
const LIENS_PROPOSES = [
  ...Object.entries(LIENS_SPECIAUX),
  ['/', 'Accueil'],
  ['/reglement', 'Règlement'],
  ['/cgu', 'Conditions générales'],
  ['/mentions-legales', 'Mentions légales'],
  ['/confidentialite', 'Confidentialité'],
] as const

export const metaDe = (s: z.ZodType): MetaChamp | undefined => champs.get(s)

export interface FormulaireSchemaProps {
  schema: z.ZodType
  valeur: unknown
  onChange: (v: unknown) => void
  erreurs?: ReadonlyMap<string, string>
  images: SourcesImages
}

/** Formulaire d'une section : champs du schéma racine (un objet). */
export function FormulaireSchema({ schema, valeur, onChange, erreurs = new Map(), images }: FormulaireSchemaProps) {
  return (
    <Contexte value={{ erreurs, images }}>
      <datalist id={ID_LIENS}>
        {LIENS_PROPOSES.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </datalist>
      {schema instanceof z.ZodObject ? (
        <ChampsObjet schema={schema} valeur={valeur as Record<string, unknown>} onChange={onChange} chemin="" />
      ) : null}
    </Contexte>
  )
}

/** Champs « larges » : sur toute la largeur de la grille. */
const LARGES = new Set(['texteLong', 'image', 'objet', 'liste', 'document'])

function ChampsObjet({
  schema,
  valeur,
  onChange,
  chemin,
}: {
  schema: z.ZodObject
  valeur: Record<string, unknown>
  onChange: (v: unknown) => void
  chemin: string
}) {
  const entrees = Object.entries(schema.shape as Record<string, z.ZodType>)
  return (
    <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
      {entrees.map(([cle, sous]) => {
        const meta = metaDe(sous)
        return (
          <div key={cle} className={cx(meta && LARGES.has(meta.type) && 'sm:col-span-2')}>
            <ChampSchema
              schema={sous}
              valeur={valeur?.[cle]}
              onChange={(v) => onChange({ ...valeur, [cle]: v })}
              chemin={chemin ? `${chemin}.${cle}` : cle}
            />
          </div>
        )
      })}
    </div>
  )
}

function ChampSchema({ schema, valeur, onChange, chemin }: { schema: z.ZodType; valeur: unknown; onChange: (v: unknown) => void; chemin: string }) {
  const { erreurs, images } = useFormulaire()
  const meta = metaDe(schema)
  if (!meta) return null
  const erreur = erreurs.get(chemin) ?? null

  switch (meta.type) {
    case 'objet':
      return (
        <fieldset className="rounded-lg border border-white/[0.08] p-4">
          <legend className="px-1.5 text-[13px] font-semibold text-white/85">{meta.label}</legend>
          {meta.aide ? <p className="mb-3 text-xs text-white/40">{meta.aide}</p> : null}
          <ChampsObjet schema={schema as z.ZodObject} valeur={valeur as Record<string, unknown>} onChange={onChange} chemin={chemin} />
        </fieldset>
      )

    case 'liste': {
      const element = (schema as z.ZodArray).element as z.ZodType
      const elements = Array.isArray(valeur) ? valeur : []
      const nbErreurs = [...erreurs.keys()].filter((k) => k.startsWith(`${chemin}.`)).length
      return (
        <div className="space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-[13px] font-semibold text-white/85">{meta.label}</p>
            <p className="text-xs text-white/35">
              {elements.length}
              {meta.max ? ` / ${meta.max}` : ''}
              {meta.min && meta.min === meta.max ? ' (nombre fixe)' : ''}
            </p>
          </div>
          {meta.aide ? <p className="text-xs text-white/40">{meta.aide}</p> : null}
          {erreur ? <p className="text-xs text-red-300">{erreur}</p> : null}
          {nbErreurs ? <p className="text-xs text-red-300">{nbErreurs > 1 ? `${nbErreurs} champs à corriger` : '1 champ à corriger'} dans cette liste.</p> : null}
          <ListEditor
            elements={elements}
            onChange={onChange}
            min={meta.min}
            max={meta.max}
            libelleElement={meta.libelleElement ?? 'Élément'}
            titre={(el) => {
              const t = meta.titreElement ? (el as Record<string, unknown>)?.[meta.titreElement] : el
              return typeof t === 'string' ? t : ''
            }}
            nouveau={() => valeurVide(element, elements[0])}
            rendu={(el, maj, i) =>
              element instanceof z.ZodObject ? (
                <ChampsObjet schema={element} valeur={el as Record<string, unknown>} onChange={maj} chemin={`${chemin}.${i}`} />
              ) : (
                <ChampSchema schema={element} valeur={el} onChange={maj} chemin={`${chemin}.${i}`} />
              )
            }
          />
        </div>
      )
    }

    case 'document':
      return (
        <Field label={meta.label} aide={meta.aide} erreur={erreur}>
          {(a) => (
            <Suspense fallback={<div className="h-72 rounded-lg border border-white/10 bg-black/30" />}>
              <EditeurRiche {...a} label={meta.label} profil={meta.profil ?? 'legal'} valeur={valeur as DocTiptap} onChange={onChange} />
            </Suspense>
          )}
        </Field>
      )

    case 'image':
      return (
        <Field label={meta.label} aide={meta.aide} erreur={erreur}>
          {(a) => <ImagePicker {...a} valeur={String(valeur ?? '')} onChange={onChange} sources={images} facultative={schema.safeParse('').success} />}
        </Field>
      )

    case 'icone':
      return (
        <Field label={meta.label} erreur={erreur}>
          {(a) => <ChoixIcone {...a} valeur={String(valeur ?? '')} onChange={onChange} label={meta.label} />}
        </Field>
      )

    case 'couleur':
      return (
        <Field label={meta.label} aide={meta.aide} erreur={erreur}>
          {(a) => (
            <div className="flex items-center gap-2">
              {/* Pastille de la couleur réelle (rgba compris) ; le sélecteur natif s'ouvre au clic. */}
              <span className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-[repeating-conic-gradient(#333_0_25%,#222_0_50%)] bg-[length:12px_12px]">
                <span className="absolute inset-0" style={{ background: String(valeur ?? '') }} />
                <input
                  type="color"
                  aria-label={`${meta.label} : sélecteur de couleur`}
                  value={/^#[0-9a-f]{6}$/i.test(String(valeur)) ? String(valeur) : '#000000'}
                  onChange={(e) => onChange(e.target.value)}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
              </span>
              <Input {...a} value={String(valeur ?? '')} onChange={(e) => onChange(e.target.value)} spellCheck={false} className="font-mono text-xs" />
            </div>
          )}
        </Field>
      )

    case 'nombre':
      return (
        <Field label={meta.label} aide={meta.aide} erreur={erreur}>
          {(a) => (
            <Input
              {...a}
              type="number"
              inputMode="numeric"
              min={0}
              value={typeof valeur === 'number' ? valeur : 0}
              onChange={(e) => onChange(e.target.value === '' ? 0 : Number(e.target.value))}
            />
          )}
        </Field>
      )

    case 'choix':
      return (
        <Field label={meta.label} aide={meta.aide} erreur={erreur}>
          {(a) => (
            <Select {...a} value={String(valeur ?? '')} onChange={(e) => onChange(e.target.value)}>
              {meta.options?.map((o) => (
                <option key={o.valeur} value={o.valeur}>
                  {o.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )

    case 'lien':
      return (
        <Field label={meta.label} aide={meta.aide ?? 'https://…, /page, #ancre, ou @discord / @jouer (liens des réglages)'} erreur={erreur}>
          {(a) => <Input {...a} list={ID_LIENS} value={String(valeur ?? '')} onChange={(e) => onChange(e.target.value)} spellCheck={false} />}
        </Field>
      )

    case 'texteLong':
      return (
        <Field label={meta.label} aide={meta.aide} erreur={erreur}>
          {(a) => <Textarea {...a} rows={4} value={String(valeur ?? '')} onChange={(e) => onChange(e.target.value)} />}
        </Field>
      )

    default:
      return (
        <Field label={meta.label} aide={meta.aide} erreur={erreur}>
          {(a) => <Input {...a} value={String(valeur ?? '')} onChange={(e) => onChange(e.target.value)} />}
        </Field>
      )
  }
}

function ChoixIcone({ valeur, onChange, label, ...a }: { valeur: string; onChange: (v: string) => void; label: string; id: string; 'aria-describedby'?: string }) {
  const [ouvert, setOuvert] = useState(false)
  const Icone = iconeContenu(valeur)
  return (
    <>
      <Button {...a} variante="secondaire" onClick={() => setOuvert(true)} icone={<Icone className="h-4 w-4" aria-hidden />} className="w-full justify-start">
        {valeur}
      </Button>
      <Dialog open={ouvert} onClose={() => setOuvert(false)} titre={`${label} : choisir une icône`} taille="lg">
        <ul className="grid grid-cols-4 gap-2 sm:grid-cols-6">
          {NOMS_ICONES.map((nom) => {
            const I = ICONES[nom]
            return (
              <li key={nom}>
                <button
                  type="button"
                  aria-pressed={nom === valeur}
                  onClick={() => {
                    onChange(nom)
                    setOuvert(false)
                  }}
                  className={cx(
                    'flex w-full flex-col items-center gap-1.5 rounded-lg border px-2 py-3 text-[11px] text-white/60 transition-colors',
                    nom === valeur ? 'border-crimson-light bg-crimson/10 text-white' : 'border-white/[0.08] hover:border-white/25',
                  )}
                >
                  <I className="h-5 w-5" aria-hidden />
                  <span className="truncate">{nom}</span>
                </button>
              </li>
            )
          })}
        </ul>
      </Dialog>
    </>
  )
}

/** Valeur d'un nouvel élément de liste ; couleurs, icônes et choix repris du premier élément. */
export function valeurVide(schema: z.ZodType, modele?: unknown): unknown {
  const meta = metaDe(schema)
  const repris = (v: unknown) => (typeof modele === typeof v || (modele !== undefined && v === undefined) ? modele : v)
  if (schema instanceof z.ZodObject) {
    const m = (modele ?? {}) as Record<string, unknown>
    return Object.fromEntries(Object.entries(schema.shape as Record<string, z.ZodType>).map(([k, s]) => [k, valeurVide(s, m[k])]))
  }
  if (schema instanceof z.ZodArray) return []
  switch (meta?.type) {
    case 'couleur':
      return repris('#ffffff')
    case 'icone':
      return repris(NOMS_ICONES[0])
    case 'choix':
      return repris(meta.options?.[0]?.valeur ?? '')
    case 'nombre':
      return 0
    case 'document':
      return { type: 'doc', content: [{ type: 'paragraph' }] }
    case 'image':
      return repris('')
    default:
      return ''
  }
}

/** Libellé lisible d'un chemin d'erreur (« Onglets › 2 › Titre »). */
export function libelleChemin(schema: z.ZodType, chemin: string): string {
  const morceaux: string[] = []
  let courant: z.ZodType | undefined = schema
  for (const p of chemin.split('.')) {
    if (!courant) break
    if (courant instanceof z.ZodObject) courant = (courant.shape as Record<string, z.ZodType>)[p]
    else if (courant instanceof z.ZodArray) {
      morceaux.push(String(Number(p) + 1))
      courant = courant.element as z.ZodType
      continue
    } else break
    const m = courant ? metaDe(courant) : undefined
    morceaux.push(m?.label ?? p)
  }
  return morceaux.join(' › ')
}
