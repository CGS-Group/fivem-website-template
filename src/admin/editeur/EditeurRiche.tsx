// Éditeur de texte riche (Tiptap) partagé par les pages légales et le
// règlement. Le profil règle les blocs proposés ; le serveur assainit de
// toute façon le document avec le même profil (server/regulations/sanitize.ts).
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { EditorContent, useEditor, useEditorState, type Editor, type JSONContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import {
  Bold,

  ChevronsDownUp,
  Code,
  Heading2,
  Heading3,
  Italic,
  Link as IconeLien,
  List,
  ListOrdered,
  MessageSquareWarning,
  Minus,
  PanelTop,
  Plus,
  Quote,
  Redo2,
  SquareCode,
  Strikethrough,
  Undo2,
  Video,
} from 'lucide-react'
import { Button, Input, cx } from '../../ui'
import { EXTENSIONS_REGLEMENT, VARIANTES_ENCADRE, VariantesLegales, urlVideoYoutube, type VarianteEncadre } from './extensions'

export type ProfilEditeur = 'legal' | 'reglement'
export type DocTiptap = { type: 'doc'; content?: unknown[] }

/** Variables remplacées au rendu des pages légales (cf. src/lib/legalRenderer.tsx). */
const VARIABLES_LEGALES = [
  ['nom', 'Nom du serveur'],
  ['domaine', 'Domaine du site'],
  ['contact', 'E-mail de contact'],
  ['hebergeur', "Nom de l'hébergeur"],
  ['hebergeur_url', "Site de l'hébergeur"],
  ['hebergeur_domaine', "Domaine de l'hébergeur"],
] as const

const RE_LIEN_VARIABLE = /^(mailto:)?\{\{[a-z_]{1,32}\}\}$/

function extensions(profil: ProfilEditeur) {
  const legal = profil === 'legal'
  return [
    StarterKit.configure({
      heading: { levels: legal ? [2, 3] : [2, 3, 4] },
      underline: false,
      strike: legal ? false : undefined,
      code: legal ? false : undefined,
      codeBlock: legal ? false : undefined,
      link: {
        openOnClick: false,
        autolink: true,
        defaultProtocol: 'https',
        isAllowedUri: (url, ctx) => (legal && RE_LIEN_VARIABLE.test(url)) || ctx.defaultValidate(url),
      },
    }),
    ...(legal ? [VariantesLegales] : EXTENSIONS_REGLEMENT),
  ]
}

export interface EditeurRicheProps {
  valeur: DocTiptap
  onChange: (doc: DocTiptap) => void
  profil: ProfilEditeur
  id?: string
  'aria-describedby'?: string
  label?: string
}

export function EditeurRiche({ valeur, onChange, profil, id, label, ...aria }: EditeurRicheProps) {
  const dernier = useRef<string>(JSON.stringify(valeur))
  const editor = useEditor({
    extensions: extensions(profil),
    content: valeur as JSONContent,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        ...(id ? { id } : {}),
        role: 'textbox',
        'aria-multiline': 'true',
        ...(label ? { 'aria-label': label } : {}),
        ...(aria['aria-describedby'] ? { 'aria-describedby': aria['aria-describedby'] } : {}),
      },
    },
    onUpdate: ({ editor }) => {
      const doc = editor.getJSON() as DocTiptap
      dernier.current = JSON.stringify(doc)
      onChange(doc)
    },
  })

  // Valeur remplacée de l'extérieur (restauration, contenu d'origine).
  useEffect(() => {
    if (!editor) return
    const s = JSON.stringify(valeur)
    if (s !== dernier.current) {
      dernier.current = s
      editor.commands.setContent(valeur as JSONContent, { emitUpdate: false })
    }
  }, [editor, valeur])

  return (
    <div className="editeur-riche overflow-hidden rounded-lg border border-white/10 bg-black/30 focus-within:border-crimson-light/60">
      {editor ? <BarreOutils editor={editor} profil={profil} /> : <div className="h-11 border-b border-white/[0.06]" />}
      <EditorContent editor={editor} />
    </div>
  )
}

function BoutonOutil({ label, actif, onClick, children, disabled }: { label: string; actif?: boolean; onClick: () => void; children: ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={actif}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cx(
        'inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors disabled:opacity-30',
        actif ? 'bg-crimson/25 text-gold-light' : 'text-white/60 hover:bg-white/[0.07] hover:text-white',
      )}
    >
      {children}
    </button>
  )
}

const Separateur = () => <span className="mx-1 h-5 w-px bg-white/10" aria-hidden />
const ic = 'h-4 w-4'

function BarreOutils({ editor, profil }: { editor: Editor; profil: ProfilEditeur }) {
  const legal = profil === 'legal'
  const etat = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      gras: e.isActive('bold'),
      italique: e.isActive('italic'),
      barre: e.isActive('strike'),
      code: e.isActive('code'),
      h2: e.isActive('heading', { level: 2 }),
      h3: e.isActive('heading', { level: 3 }),
      puces: e.isActive('bulletList'),
      numeros: e.isActive('orderedList'),
      citation: e.isActive('blockquote'),
      blocCode: e.isActive('codeBlock'),
      lien: e.isActive('link'),
      href: (e.getAttributes('link').href as string | undefined) ?? '',
      encadre: e.isActive('callout'),
      varianteEncadre: (e.getAttributes('callout').variant as VarianteEncadre | undefined) ?? 'info',
      onglet: e.isActive('tabsItem'),
      libelleOnglet: (e.getAttributes('tabsItem').label as string | undefined) ?? '',
      paragraphe: e.isActive('paragraph'),
      attenue: e.getAttributes('paragraph').variant === 'muted',
      varianteListe: (e.getAttributes('bulletList').variant as string | null | undefined) ?? '',
      annuler: e.can().undo(),
      retablir: e.can().redo(),
    }),
  })
  const [saisie, setSaisie] = useState<null | 'lien' | 'video'>(null)
  const [texteSaisie, setTexteSaisie] = useState('')
  const [erreurSaisie, setErreurSaisie] = useState<string | null>(null)
  const c = () => editor.chain().focus()

  const ouvrir = (type: 'lien' | 'video') => {
    setSaisie(saisie === type ? null : type)
    setTexteSaisie(type === 'lien' ? etat.href : '')
    setErreurSaisie(null)
  }
  const valider = () => {
    const v = texteSaisie.trim()
    if (saisie === 'lien') {
      if (!v) c().extendMarkRange('link').unsetLink().run()
      else if (!c().extendMarkRange('link').setLink({ href: v }).run()) return setErreurSaisie('Lien refusé (https://…, /chemin, mailto:…)')
    } else if (saisie === 'video') {
      if (!urlVideoYoutube(v) || !c().insererVideo(v).run()) return setErreurSaisie('Adresse YouTube attendue')
    }
    setSaisie(null)
  }

  return (
    <div className="border-b border-white/[0.06] bg-white/[0.02]">
      <div role="toolbar" aria-label="Mise en forme" className="flex flex-wrap items-center gap-0.5 px-2 py-1.5">
        <BoutonOutil label="Titre de section" actif={etat.h2} onClick={() => c().toggleHeading({ level: 2 }).run()}>
          <Heading2 className={ic} />
        </BoutonOutil>
        <BoutonOutil label="Sous-titre" actif={etat.h3} onClick={() => c().toggleHeading({ level: 3 }).run()}>
          <Heading3 className={ic} />
        </BoutonOutil>
        <Separateur />
        <BoutonOutil label="Gras" actif={etat.gras} onClick={() => c().toggleBold().run()}>
          <Bold className={ic} />
        </BoutonOutil>
        <BoutonOutil label="Italique" actif={etat.italique} onClick={() => c().toggleItalic().run()}>
          <Italic className={ic} />
        </BoutonOutil>
        {!legal ? (
          <>
            <BoutonOutil label="Barré" actif={etat.barre} onClick={() => c().toggleStrike().run()}>
              <Strikethrough className={ic} />
            </BoutonOutil>
            <BoutonOutil label="Code" actif={etat.code} onClick={() => c().toggleCode().run()}>
              <Code className={ic} />
            </BoutonOutil>
          </>
        ) : null}
        <BoutonOutil label="Lien" actif={etat.lien || saisie === 'lien'} onClick={() => ouvrir('lien')}>
          <IconeLien className={ic} />
        </BoutonOutil>
        <Separateur />
        <BoutonOutil label="Liste à puces" actif={etat.puces} onClick={() => c().toggleBulletList().run()}>
          <List className={ic} />
        </BoutonOutil>
        <BoutonOutil label="Liste numérotée" actif={etat.numeros} onClick={() => c().toggleOrderedList().run()}>
          <ListOrdered className={ic} />
        </BoutonOutil>
        <BoutonOutil label={legal ? 'Encadré' : 'Citation'} actif={etat.citation} onClick={() => c().toggleBlockquote().run()}>
          <Quote className={ic} />
        </BoutonOutil>
        <BoutonOutil label="Séparateur" onClick={() => c().setHorizontalRule().run()}>
          <Minus className={ic} />
        </BoutonOutil>
        {!legal ? (
          <>
            <BoutonOutil label="Bloc de code" actif={etat.blocCode} onClick={() => c().toggleCodeBlock().run()}>
              <SquareCode className={ic} />
            </BoutonOutil>
            <Separateur />
            <BoutonOutil label="Encadré coloré" actif={etat.encadre} onClick={() => c().basculerEncadre(etat.varianteEncadre).run()}>
              <MessageSquareWarning className={ic} />
            </BoutonOutil>
            <BoutonOutil label="Bloc dépliant" onClick={() => c().insererDepliant().run()}>
              <ChevronsDownUp className={ic} />
            </BoutonOutil>
            <BoutonOutil label="Onglets" onClick={() => c().insererOnglets().run()}>
              <PanelTop className={ic} />
            </BoutonOutil>
            <BoutonOutil label="Vidéo YouTube" actif={saisie === 'video'} onClick={() => ouvrir('video')}>
              <Video className={ic} />
            </BoutonOutil>
          </>
        ) : null}
        <Separateur />
        <BoutonOutil label="Annuler" disabled={!etat.annuler} onClick={() => c().undo().run()}>
          <Undo2 className={ic} />
        </BoutonOutil>
        <BoutonOutil label="Rétablir" disabled={!etat.retablir} onClick={() => c().redo().run()}>
          <Redo2 className={ic} />
        </BoutonOutil>
      </div>

      {/* Réglages contextuels du bloc sous le curseur. */}
      <div className="flex flex-wrap items-center gap-2 px-3 empty:hidden [&:not(:empty)]:pb-2">
        {legal && etat.paragraphe ? (
          <label className="inline-flex items-center gap-1.5 text-xs text-white/55">
            <input
              type="checkbox"
              checked={etat.attenue}
              onChange={() => c().updateAttributes('paragraph', { variant: etat.attenue ? null : 'muted' }).run()}
              className="accent-crimson"
            />
            Paragraphe atténué
          </label>
        ) : null}
        {legal && etat.puces ? (
          <select
            aria-label="Style de la liste"
            value={etat.varianteListe}
            onChange={(e) => c().updateAttributes('bulletList', { variant: e.target.value || null }).run()}
            className="h-7 rounded-md border border-white/10 bg-black/40 px-2 text-xs text-white/80 [&>option]:bg-dark-card"
          >
            <option value="">Liste à puces</option>
            <option value="tight">Liste serrée</option>
            <option value="plain">Liste sans puces</option>
          </select>
        ) : null}
        {legal ? (
          <select
            aria-label="Insérer une variable"
            value=""
            onChange={(e) => {
              if (e.target.value) c().insertContent(`{{${e.target.value}}}`).run()
            }}
            className="h-7 rounded-md border border-white/10 bg-black/40 px-2 text-xs text-white/80 [&>option]:bg-dark-card"
          >
            <option value="">Insérer une variable…</option>
            {VARIABLES_LEGALES.map(([v, l]) => (
              <option key={v} value={v}>
                {`{{${v}}}`} — {l}
              </option>
            ))}
          </select>
        ) : null}
        {!legal && etat.encadre ? (
          <select
            aria-label="Type d'encadré"
            value={etat.varianteEncadre}
            onChange={(e) => c().updateAttributes('callout', { variant: e.target.value }).run()}
            className="h-7 rounded-md border border-white/10 bg-black/40 px-2 text-xs text-white/80 [&>option]:bg-dark-card"
          >
            {VARIANTES_ENCADRE.map((v) => (
              <option key={v.valeur} value={v.valeur}>
                Encadré : {v.label}
              </option>
            ))}
          </select>
        ) : null}
        {!legal && etat.onglet ? (
          <>
            <input
              aria-label="Nom de l'onglet"
              value={etat.libelleOnglet}
              maxLength={80}
              onChange={(e) => editor.chain().updateAttributes('tabsItem', { label: e.target.value }).run()}
              className="h-7 w-44 rounded-md border border-white/10 bg-black/40 px-2 text-xs text-white/80"
            />
            <Button taille="sm" variante="fantome" icone={<Plus className="h-3.5 w-3.5" aria-hidden />} onClick={() => c().ajouterOnglet().run()}>
              Onglet
            </Button>
          </>
        ) : null}
      </div>

      {saisie ? (
        <form
          className="flex flex-wrap items-center gap-2 border-t border-white/[0.06] px-3 py-2"
          onSubmit={(e) => {
            e.preventDefault()
            valider()
          }}
        >
          <Input
            autoFocus
            aria-label={saisie === 'lien' ? 'Adresse du lien' : 'Adresse de la vidéo YouTube'}
            placeholder={saisie === 'lien' ? (legal ? 'https://…, /cgu, mailto:{{contact}}' : 'https://… ou /reglement/…') : 'https://www.youtube.com/watch?v=…'}
            value={texteSaisie}
            onChange={(e) => setTexteSaisie(e.target.value)}
            className="h-8 max-w-sm flex-1"
          />
          <Button type="submit" taille="sm">
            {saisie === 'lien' ? (texteSaisie.trim() ? 'Appliquer' : 'Retirer le lien') : 'Insérer'}
          </Button>
          <Button taille="sm" variante="fantome" onClick={() => setSaisie(null)}>
            Annuler
          </Button>
          {erreurSaisie ? <p className="w-full text-xs text-red-300">{erreurSaisie}</p> : null}
        </form>
      ) : null}
    </div>
  )
}
