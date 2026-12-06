// Règlement : catégories et pages (ordre, brouillon/publié), éditeur de texte
// riche (profil « reglement »), historique des versions et restauration.
import { useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, ExternalLink, FilePlus2, FolderPlus, History, Pencil, RotateCcw, Save, ScrollText, Trash2 } from 'lucide-react'
import { Alert, Badge, Button, Card, Dialog, EmptyState, Field, Input, Select, Switch, Textarea, cx, useToast } from '../../ui'
import { EnTetePage, dateCourte } from '../Layout'
import { requete, useDonnees } from '../api'
import { aLeRole } from '../navigation'
import { EditeurRiche, type DocTiptap } from '../editeur/EditeurRiche'
import type { UtilisateurVue } from '../types'

interface PageResume {
  id: string
  slug: string
  title: string
  excerpt: string | null
  order: number
  published: boolean
  updatedAt: string
}
interface Categorie {
  id: string
  slug: string
  title: string
  icon: string | null
  order: number
  pages: PageResume[]
}
interface PageComplete extends PageResume {
  content: DocTiptap
  category: { id: string; slug: string; title: string }
  updatedBy: { displayName: string } | null
}
interface RevisionPage {
  id: string
  title: string
  message: string | null
  createdAt: string
  author: { displayName: string } | null
}

/** Slug d'URL à partir d'un titre (« Règles générales » → « regles-generales »). */
export function slugifier(texte: string): string {
  return texte
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
    .replace(/-+$/, '')
}

const RE_SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/

export default function ReglementAdmin({ user }: { user: UtilisateurVue }) {
  const toast = useToast()
  const admin = aLeRole(user.role, 'ADMIN')
  const { data, erreur, recharger } = useDonnees<{ categories: Categorie[] }>('/api/admin/regulations')
  const [selection, setSelection] = useState<string | null>(null)
  const [fenetreCat, setFenetreCat] = useState<null | { cat?: Categorie }>(null)
  const [fenetrePage, setFenetrePage] = useState<null | { categorieId: string }>(null)
  const [catASupprimer, setCatASupprimer] = useState<Categorie | null>(null)
  const categories = useMemo(() => data?.categories ?? [], [data])

  useEffect(() => {
    if (!selection && categories[0]?.pages[0]) setSelection(categories[0].pages[0].id)
  }, [categories, selection])

  const reordonner = async (nouvelles: Categorie[]) => {
    const r = await requete('POST', '/api/admin/regulations/reorder', {
      categories: nouvelles.map((c, i) => ({ id: c.id, order: i, pages: c.pages.map((p, j) => ({ id: p.id, order: j })) })),
    })
    if (!r.ok) toast(r.erreur ?? 'Réordonnancement impossible', 'erreur')
    await recharger()
  }
  const echanger = <T,>(liste: T[], i: number, j: number) => {
    const copie = [...liste]
    ;[copie[i], copie[j]] = [copie[j], copie[i]]
    return copie
  }

  const supprimerCategorie = async () => {
    if (!catASupprimer) return
    const r = await requete('DELETE', `/api/admin/regulations/categories/${catASupprimer.id}`)
    setCatASupprimer(null)
    if (!r.ok) return toast(r.erreur ?? 'Suppression impossible', 'erreur')
    if (catASupprimer.pages.some((p) => p.id === selection)) setSelection(null)
    toast('Catégorie supprimée.', 'succes')
    await recharger()
  }

  return (
    <>
      <EnTetePage
        titre="Règlement"
        description="Catégories et pages du règlement. Une page en brouillon n'apparaît pas sur le site."
        actions={
          <>
            <a href="/reglement" target="_blank" rel="noopener" className="inline-flex h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-white/70 hover:bg-white/[0.06] hover:text-white">
              <ExternalLink className="h-4 w-4" aria-hidden /> Voir le règlement
            </a>
            <Button icone={<FolderPlus className="h-4 w-4" aria-hidden />} onClick={() => setFenetreCat({})}>
              Nouvelle catégorie
            </Button>
          </>
        }
      />
      {erreur ? <Alert ton="erreur">{erreur}</Alert> : null}
      <div className="grid items-start gap-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <Card titre="Sommaire" plein>
          {!categories.length ? (
            <EmptyState icone={<ScrollText className="h-5 w-5" />} titre="Règlement vide" description="Créez une catégorie, puis ses pages." />
          ) : (
            <ol className="divide-y divide-white/[0.06]">
              {categories.map((cat, i) => (
                <li key={cat.id} className="py-2">
                  <div className="flex items-center gap-0.5 pr-2 pl-4">
                    <p className="min-w-0 flex-1 truncate text-[13px] font-semibold text-white">{cat.title}</p>
                    <Button taille="icone" variante="fantome" aria-label={`Monter la catégorie ${cat.title}`} disabled={i === 0} onClick={() => void reordonner(echanger(categories, i, i - 1))} icone={<ArrowUp className="h-3.5 w-3.5" aria-hidden />} />
                    <Button
                      taille="icone"
                      variante="fantome"
                      aria-label={`Descendre la catégorie ${cat.title}`}
                      disabled={i === categories.length - 1}
                      onClick={() => void reordonner(echanger(categories, i, i + 1))}
                      icone={<ArrowDown className="h-3.5 w-3.5" aria-hidden />}
                    />
                    <Button taille="icone" variante="fantome" aria-label={`Modifier la catégorie ${cat.title}`} onClick={() => setFenetreCat({ cat })} icone={<Pencil className="h-3.5 w-3.5" aria-hidden />} />
                    <Button taille="icone" variante="fantome" aria-label={`Ajouter une page à ${cat.title}`} onClick={() => setFenetrePage({ categorieId: cat.id })} icone={<FilePlus2 className="h-3.5 w-3.5" aria-hidden />} />
                    {admin ? (
                      <Button taille="icone" variante="fantome" aria-label={`Supprimer la catégorie ${cat.title}`} onClick={() => setCatASupprimer(cat)} icone={<Trash2 className="h-3.5 w-3.5" aria-hidden />} className="hover:text-red-300" />
                    ) : null}
                  </div>
                  <ul className="mt-1 space-y-0.5 px-2">
                    {cat.pages.map((p, j) => (
                      <li key={p.id} className={cx('flex items-center rounded-md', p.id === selection ? 'bg-crimson/15' : 'hover:bg-white/[0.04]')}>
                        <button
                          type="button"
                          aria-current={p.id === selection ? 'true' : undefined}
                          onClick={() => setSelection(p.id)}
                          className={cx('flex min-w-0 flex-1 items-center gap-2 px-3 py-1.5 text-left text-[13px]', p.id === selection ? 'text-white' : 'text-white/65')}
                        >
                          <span className="truncate">{p.title}</span>
                          {!p.published ? <Badge ton="alerte">Brouillon</Badge> : null}
                        </button>
                        <Button
                          taille="icone"
                          variante="fantome"
                          aria-label={`Monter la page ${p.title}`}
                          disabled={j === 0}
                          onClick={() => void reordonner(categories.map((c) => (c.id === cat.id ? { ...c, pages: echanger(c.pages, j, j - 1) } : c)))}
                          icone={<ArrowUp className="h-3.5 w-3.5" aria-hidden />}
                        />
                        <Button
                          taille="icone"
                          variante="fantome"
                          aria-label={`Descendre la page ${p.title}`}
                          disabled={j === cat.pages.length - 1}
                          onClick={() => void reordonner(categories.map((c) => (c.id === cat.id ? { ...c, pages: echanger(c.pages, j, j + 1) } : c)))}
                          icone={<ArrowDown className="h-3.5 w-3.5" aria-hidden />}
                        />
                      </li>
                    ))}
                    {!cat.pages.length ? <li className="px-3 py-1.5 text-xs text-white/35">Aucune page</li> : null}
                  </ul>
                </li>
              ))}
            </ol>
          )}
        </Card>

        {selection ? (
          <EditeurPage
            key={selection}
            id={selection}
            admin={admin}
            categories={categories}
            onModifiee={recharger}
            onSupprimee={async () => {
              setSelection(null)
              await recharger()
            }}
          />
        ) : (
          <Card>
            <EmptyState titre="Aucune page sélectionnée" description="Choisissez une page dans le sommaire, ou créez-en une." />
          </Card>
        )}
      </div>

      {fenetreCat ? (
        <FenetreCategorie
          cat={fenetreCat.cat}
          onClose={() => setFenetreCat(null)}
          onEnregistree={async () => {
            setFenetreCat(null)
            await recharger()
          }}
        />
      ) : null}
      {fenetrePage ? (
        <FenetreNouvellePage
          categories={categories}
          categorieId={fenetrePage.categorieId}
          onClose={() => setFenetrePage(null)}
          onCreee={async (id) => {
            setFenetrePage(null)
            await recharger()
            setSelection(id)
          }}
        />
      ) : null}
      <Dialog
        open={catASupprimer !== null}
        onClose={() => setCatASupprimer(null)}
        titre={`Supprimer « ${catASupprimer?.title ?? ''} » ?`}
        description={`La catégorie et ses ${catASupprimer?.pages.length ?? 0} page(s) sont supprimées définitivement, historique compris.`}
        taille="sm"
        pied={
          <>
            <Button variante="secondaire" onClick={() => setCatASupprimer(null)}>
              Annuler
            </Button>
            <Button variante="danger" onClick={() => void supprimerCategorie()}>
              Supprimer
            </Button>
          </>
        }
      />
    </>
  )
}

function FenetreCategorie({ cat, onClose, onEnregistree }: { cat?: Categorie; onClose: () => void; onEnregistree: () => void }) {
  const [titre, setTitre] = useState(cat?.title ?? '')
  const [slug, setSlug] = useState(cat?.slug ?? '')
  const [slugManuel, setSlugManuel] = useState(Boolean(cat))
  const [icone, setIcone] = useState(cat?.icon ?? '')
  const [erreur, setErreur] = useState<string | null>(null)
  const [envoi, setEnvoi] = useState(false)
  const valider = async () => {
    setEnvoi(true)
    const corps = { title: titre.trim(), slug, icon: icone.trim() || null }
    const r = cat ? await requete('PATCH', `/api/admin/regulations/categories/${cat.id}`, corps) : await requete('POST', '/api/admin/regulations/categories', corps)
    setEnvoi(false)
    if (!r.ok) return setErreur(r.erreur)
    onEnregistree()
  }
  return (
    <Dialog
      open
      onClose={onClose}
      titre={cat ? 'Modifier la catégorie' : 'Nouvelle catégorie'}
      pied={
        <>
          <Button variante="secondaire" onClick={onClose}>
            Annuler
          </Button>
          <Button chargement={envoi} disabled={!titre.trim() || !RE_SLUG.test(slug)} onClick={() => void valider()}>
            Enregistrer
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {erreur ? <Alert ton="erreur">{erreur}</Alert> : null}
        <Field label="Titre">
          {(a) => (
            <Input
              {...a}
              autoFocus
              value={titre}
              maxLength={120}
              onChange={(e) => {
                setTitre(e.target.value)
                if (!slugManuel) setSlug(slugifier(e.target.value))
              }}
            />
          )}
        </Field>
        <Field label="Adresse" aide={`/reglement/${slug || '…'}`} erreur={slug && !RE_SLUG.test(slug) ? 'Minuscules, chiffres et tirets' : null}>
          {(a) => (
            <Input
              {...a}
              value={slug}
              maxLength={64}
              onChange={(e) => {
                setSlugManuel(true)
                setSlug(e.target.value)
              }}
            />
          )}
        </Field>
        <Field label="Icône (facultative)" aide="Nom d'icône Lucide, par exemple « shield » ou « car ».">
          {(a) => <Input {...a} value={icone} maxLength={48} onChange={(e) => setIcone(e.target.value)} />}
        </Field>
      </div>
    </Dialog>
  )
}

function FenetreNouvellePage({ categories, categorieId, onClose, onCreee }: { categories: Categorie[]; categorieId: string; onClose: () => void; onCreee: (id: string) => void }) {
  const [titre, setTitre] = useState('')
  const [slug, setSlug] = useState('')
  const [slugManuel, setSlugManuel] = useState(false)
  const [cat, setCat] = useState(categorieId)
  const [erreur, setErreur] = useState<string | null>(null)
  const [envoi, setEnvoi] = useState(false)
  const creer = async () => {
    setEnvoi(true)
    const r = await requete<{ id: string }>('POST', '/api/admin/regulations/pages', { categoryId: cat, title: titre.trim(), slug, published: false })
    setEnvoi(false)
    if (!r.ok || !r.data) return setErreur(r.erreur)
    onCreee(r.data.id)
  }
  return (
    <Dialog
      open
      onClose={onClose}
      titre="Nouvelle page"
      description="La page est créée en brouillon : publiez-la quand elle est prête."
      pied={
        <>
          <Button variante="secondaire" onClick={onClose}>
            Annuler
          </Button>
          <Button chargement={envoi} disabled={!titre.trim() || !RE_SLUG.test(slug)} onClick={() => void creer()}>
            Créer
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {erreur ? <Alert ton="erreur">{erreur}</Alert> : null}
        <Field label="Catégorie">
          {(a) => (
            <Select {...a} value={cat} onChange={(e) => setCat(e.target.value)}>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Titre">
          {(a) => (
            <Input
              {...a}
              autoFocus
              value={titre}
              maxLength={200}
              onChange={(e) => {
                setTitre(e.target.value)
                if (!slugManuel) setSlug(slugifier(e.target.value))
              }}
            />
          )}
        </Field>
        <Field label="Adresse" erreur={slug && !RE_SLUG.test(slug) ? 'Minuscules, chiffres et tirets' : null}>
          {(a) => (
            <Input
              {...a}
              value={slug}
              maxLength={64}
              onChange={(e) => {
                setSlugManuel(true)
                setSlug(e.target.value)
              }}
            />
          )}
        </Field>
      </div>
    </Dialog>
  )
}

function EditeurPage({
  id,
  admin,
  categories,
  onModifiee,
  onSupprimee,
}: {
  id: string
  admin: boolean
  categories: Categorie[]
  onModifiee: () => void
  onSupprimee: () => void
}) {
  const toast = useToast()
  const { data, erreur, recharger } = useDonnees<PageComplete>(`/api/admin/regulations/pages/${id}`)
  const [page, setPage] = useState<PageComplete | null>(null)
  const [reference, setReference] = useState('')
  const [note, setNote] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const [fenetre, setFenetre] = useState<null | 'versions' | 'supprimer'>(null)

  useEffect(() => {
    if (!data) return
    setPage(data)
    setReference(JSON.stringify(champsPage(data)))
  }, [data])

  if (erreur) return <Alert ton="erreur">{erreur}</Alert>
  if (!page) return <p className="text-sm text-white/40">Chargement…</p>
  const modifie = JSON.stringify(champsPage(page)) !== reference
  const maj = (p: Partial<PageComplete>) => setPage({ ...page, ...p })
  const categorie = categories.find((c) => c.id === page.category.id)

  const enregistrer = async () => {
    if (!RE_SLUG.test(page.slug)) return toast('Adresse invalide : minuscules, chiffres et tirets.', 'erreur')
    setEnvoi(true)
    const r = await requete('PATCH', `/api/admin/regulations/pages/${id}`, { ...champsPage(page), revisionMessage: note.trim() || undefined })
    setEnvoi(false)
    if (!r.ok) return toast(r.erreur ?? 'Enregistrement impossible', 'erreur')
    setNote('')
    toast(page.published ? 'Page enregistrée : le site est à jour.' : 'Page enregistrée (brouillon, non visible sur le site).', 'succes')
    await recharger()
    onModifiee()
  }

  const supprimer = async () => {
    const r = await requete('DELETE', `/api/admin/regulations/pages/${id}`)
    setFenetre(null)
    if (!r.ok) return toast(r.erreur ?? 'Suppression impossible', 'erreur')
    toast('Page supprimée.', 'succes')
    onSupprimee()
  }

  return (
    <Card
      titre={page.title || 'Sans titre'}
      description={`Modifiée le ${dateCourte(page.updatedAt)}${page.updatedBy ? ` par ${page.updatedBy.displayName}` : ''}`}
      actions={
        <>
          <Button taille="sm" variante="fantome" icone={<History className="h-4 w-4" aria-hidden />} onClick={() => setFenetre('versions')}>
            Versions
          </Button>
          {page.published && categorie ? (
            <a
              href={`/reglement/${categorie.slug}/${data?.slug ?? page.slug}`}
              target="_blank"
              rel="noopener"
              className="inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-[13px] font-semibold text-white/70 hover:bg-white/[0.06] hover:text-white"
            >
              <ExternalLink className="h-4 w-4" aria-hidden /> Voir
            </a>
          ) : null}
          {admin ? (
            <Button taille="sm" variante="danger" icone={<Trash2 className="h-4 w-4" aria-hidden />} onClick={() => setFenetre('supprimer')}>
              Supprimer
            </Button>
          ) : null}
        </>
      }
    >
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Titre">{(a) => <Input {...a} value={page.title} maxLength={200} onChange={(e) => maj({ title: e.target.value })} />}</Field>
          <Field label="Adresse" aide={`/reglement/${categorie?.slug ?? '…'}/${page.slug}`} erreur={RE_SLUG.test(page.slug) ? null : 'Minuscules, chiffres et tirets'}>
            {(a) => <Input {...a} value={page.slug} maxLength={64} onChange={(e) => maj({ slug: e.target.value })} />}
          </Field>
        </div>
        <Field label="Résumé (facultatif)" aide="Affiché sous le titre et dans la recherche.">
          {(a) => <Textarea {...a} rows={2} value={page.excerpt ?? ''} maxLength={500} onChange={(e) => maj({ excerpt: e.target.value })} />}
        </Field>
        <Field label="Contenu">{(a) => <EditeurRiche {...a} label="Contenu de la page" profil="reglement" valeur={page.content} onChange={(content) => maj({ content })} />}</Field>
        <Switch checked={page.published} onChange={(published) => maj({ published })} label="Publiée" description="Visible sur le site et dans la recherche du règlement." />
        <div className="flex flex-wrap items-end gap-3 border-t border-white/[0.06] pt-4">
          <Field label="Note de version (facultative)" className="min-w-56 flex-1">
            {(a) => <Input {...a} value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="Ex. : précision sur les braquages" />}
          </Field>
          {modifie ? (
            <Button variante="fantome" onClick={() => setPage({ ...page, ...JSON.parse(reference) })}>
              Annuler les modifications
            </Button>
          ) : null}
          <Button disabled={!modifie} chargement={envoi} icone={<Save className="h-4 w-4" aria-hidden />} onClick={() => void enregistrer()}>
            Enregistrer
          </Button>
        </div>
      </div>

      <Dialog open={fenetre === 'versions'} onClose={() => setFenetre(null)} titre="Versions de la page" description="Chaque enregistrement garde la version précédente. Restaurer remet le titre, le résumé et le contenu." taille="lg">
        {fenetre === 'versions' ? (
          <VersionsPage
            id={id}
            onRestauree={async () => {
              setFenetre(null)
              toast('Version restaurée.', 'succes')
              await recharger()
              onModifiee()
            }}
          />
        ) : null}
      </Dialog>
      <Dialog
        open={fenetre === 'supprimer'}
        onClose={() => setFenetre(null)}
        titre="Supprimer cette page ?"
        description="La page et son historique sont supprimés définitivement."
        taille="sm"
        pied={
          <>
            <Button variante="secondaire" onClick={() => setFenetre(null)}>
              Annuler
            </Button>
            <Button variante="danger" onClick={() => void supprimer()}>
              Supprimer
            </Button>
          </>
        }
      />
    </Card>
  )
}

const champsPage = (p: PageComplete) => ({ title: p.title, slug: p.slug, excerpt: p.excerpt ?? null, published: p.published, content: p.content })

function VersionsPage({ id, onRestauree }: { id: string; onRestauree: () => void }) {
  const { data, erreur } = useDonnees<{ revisions: RevisionPage[] }>(`/api/admin/regulations/pages/${id}/revisions`)
  const [aConfirmer, setAConfirmer] = useState<string | null>(null)
  const [echec, setEchec] = useState<string | null>(null)
  if (erreur) return <Alert ton="erreur">{erreur}</Alert>
  if (!data) return <p className="text-white/40">Chargement…</p>
  if (!data.revisions.length) return <EmptyState icone={<History className="h-5 w-5" />} titre="Aucune version précédente" description="Elles apparaissent à chaque modification du titre, du résumé ou du contenu." />
  return (
    <div className="space-y-3">
      {echec ? <Alert ton="erreur">{echec}</Alert> : null}
      <ol className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.08]">
        {data.revisions.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm text-white">
                {r.title} <span className="text-white/40">· {dateCourte(r.createdAt)}</span>
              </p>
              <p className="text-xs text-white/45">
                {r.author?.displayName ?? '—'}
                {r.message ? ` · ${r.message}` : ''}
              </p>
            </div>
            {aConfirmer === r.id ? (
              <div className="flex gap-2">
                <Button taille="sm" variante="secondaire" onClick={() => setAConfirmer(null)}>
                  Annuler
                </Button>
                <Button
                  taille="sm"
                  onClick={async () => {
                    const res = await requete('POST', `/api/admin/regulations/pages/${id}/revisions/${r.id}/restore`, {})
                    if (res.ok) onRestauree()
                    else setEchec(res.erreur)
                  }}
                >
                  Confirmer
                </Button>
              </div>
            ) : (
              <Button taille="sm" variante="secondaire" icone={<RotateCcw className="h-4 w-4" aria-hidden />} onClick={() => setAConfirmer(r.id)}>
                Restaurer
              </Button>
            )}
          </li>
        ))}
      </ol>
    </div>
  )
}
