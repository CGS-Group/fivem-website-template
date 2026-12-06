import { useState, useEffect } from 'react'
import { useFivemServerCode } from '../config'

interface ServerStatus {
  online: boolean
  players: number
  maxPlayers: number
}

const HORS_LIGNE: ServerStatus = { online: false, players: 0, maxPlayers: 0 }

/**
 * Statut du serveur FiveM, demandé au serveur du site (/api/public/server-status,
 * qui interroge cfx.re avec un cache de 60 s) : le navigateur ne contacte
 * jamais FiveM directement. Indisponible = hors ligne, 0 joueur.
 */
export default function useServerStatus() {
  const fivemServerCode = useFivemServerCode()
  const [status, setStatus] = useState<ServerStatus>(HORS_LIGNE)

  useEffect(() => {
    if (!fivemServerCode) return
    let aborter: AbortController | null = null

    const check = async () => {
      // Annule une éventuelle requête précédente encore en vol
      aborter?.abort()
      aborter = new AbortController()
      const timeout = setTimeout(() => aborter?.abort(), 15_000)
      try {
        const res = await fetch('/api/public/server-status', { signal: aborter.signal })
        if (!res.ok) throw new Error()
        const data = (await res.json()) as Partial<ServerStatus>
        setStatus({
          online: data.online === true,
          players: typeof data.players === 'number' ? data.players : 0,
          maxPlayers: typeof data.maxPlayers === 'number' ? data.maxPlayers : 0,
        })
      } catch {
        setStatus(HORS_LIGNE)
      } finally {
        clearTimeout(timeout)
      }
    }

    check()
    const interval = setInterval(check, 60_000)
    return () => {
      clearInterval(interval)
      aborter?.abort()
    }
  }, [fivemServerCode])

  return status
}
