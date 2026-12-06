// Appels au serveur depuis l'administration (même origine, cookies de session).

import { useCallback, useEffect, useState } from 'react'

/** Erreur de validation renvoyée par le serveur (422) : chemin du champ et message. */
export interface ProblemeChamp {
  chemin: string
  message: string
}

export interface ReponseApi<T = unknown> {
  ok: boolean
  status: number
  data: T | null
  erreur: string | null
  code?: string
  details?: ProblemeChamp[]
}

type Methode = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

/** Requête au serveur (JSON, ou FormData pour un envoi de fichier). */
export async function requete<T = unknown>(methode: Methode, url: string, corps?: unknown): Promise<ReponseApi<T>> {
  try {
    const formulaire = corps instanceof FormData
    const res = await fetch(url, {
      method: methode,
      headers: corps === undefined || formulaire ? undefined : { 'content-type': 'application/json' },
      credentials: 'same-origin',
      body: corps === undefined ? undefined : formulaire ? corps : JSON.stringify(corps),
    })
    const data = (await res.json().catch(() => null)) as
      | (T & { error?: string; message?: string; code?: string; details?: unknown })
      | null
    return {
      ok: res.ok,
      status: res.status,
      data,
      erreur: res.ok ? null : (data?.error ?? data?.message ?? `Erreur ${res.status}`),
      code: res.ok ? undefined : data?.code,
      details: !res.ok && Array.isArray(data?.details) ? (data.details as ProblemeChamp[]) : undefined,
    }
  } catch {
    return { ok: false, status: 0, data: null, erreur: 'Le serveur ne répond pas.' }
  }
}

export const envoyerJson = <T = unknown>(url: string, corps: unknown = {}) => requete<T>('POST', url, corps)

/** Données lues au chargement d'un écran, avec rechargement. */
export function useDonnees<T>(url: string | null) {
  const [etat, setEtat] = useState<{ data: T | null; erreur: string | null; chargement: boolean }>({
    data: null,
    erreur: null,
    chargement: true,
  })
  const charger = useCallback(async () => {
    if (!url) return
    setEtat((e) => ({ ...e, chargement: true }))
    const r = await requete<T>('GET', url)
    setEtat({ data: r.data, erreur: r.erreur, chargement: false })
  }, [url])
  useEffect(() => {
    void charger()
  }, [charger])
  return { ...etat, recharger: charger }
}

/** Lance la connexion Discord (better-auth) puis revient sur `retour`. */
export async function connexionDiscord(retour: string): Promise<string | null> {
  const r = await envoyerJson<{ url?: string }>('/api/auth/sign-in/social', {
    provider: 'discord',
    callbackURL: retour,
    errorCallbackURL: `${retour}${retour.includes('?') ? '&' : '?'}erreur=connexion`,
  })
  if (r.ok && r.data?.url) {
    window.location.assign(r.data.url)
    return null
  }
  return r.erreur ?? 'Connexion Discord impossible.'
}

export async function deconnexion(): Promise<void> {
  await envoyerJson('/api/auth/sign-out')
  window.location.assign('/admin/connexion')
}
