// Contexte du rendu serveur : permet à une page de fixer le statut HTTP de la
// réponse (404 pour la page introuvable). Absent dans le navigateur.
import { createContext } from 'react'

export const SsrStatusContext = createContext<{ status: number } | null>(null)
