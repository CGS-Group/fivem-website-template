import { createLucideIcon } from 'lucide-react'

/**
 * Pictogrammes figés sur leur dessin de lucide-react 0.363.
 *
 * lucide 1.x a redessiné ces icônes (coins arrondis, tracés revus). Le site doit
 * garder exactement le même rendu : on recrée donc ces icônes avec leurs tracés
 * d'origine via createLucideIcon (mêmes classes « lucide lucide-<nom> », mêmes
 * attributs SVG ; `key` est exigée par React pour chaque tracé). Les autres icônes sont importées telles quelles depuis
 * lucide-react, leur dessin n'ayant pas changé.
 */
export const MessageSquare = createLucideIcon('message-square', [['path', { d: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z', key: 'k1' }]])
export const Play = createLucideIcon('play', [['polygon', { points: '6 3 20 12 6 21 6 3', key: 'k1' }]])
export const Zap = createLucideIcon('zap', [['path', { d: 'M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z', key: 'k1' }]])
export const Users = createLucideIcon('users', [['path', { d: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2', key: 'k1' }], ['circle', { cx: '9', cy: '7', r: '4', key: 'k2' }], ['path', { d: 'M22 21v-2a4 4 0 0 0-3-3.87', key: 'k3' }], ['path', { d: 'M16 3.13a4 4 0 0 1 0 7.75', key: 'k4' }]])
export const Menu = createLucideIcon('menu', [['line', { x1: '4', x2: '20', y1: '12', y2: '12', key: 'k1' }], ['line', { x1: '4', x2: '20', y1: '6', y2: '6', key: 'k2' }], ['line', { x1: '4', x2: '20', y1: '18', y2: '18', key: 'k3' }]])
export const Star = createLucideIcon('star', [['polygon', { points: '12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2', key: 'k1' }]])
export const BookOpen = createLucideIcon('book-open', [['path', { d: 'M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z', key: 'k1' }], ['path', { d: 'M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z', key: 'k2' }]])
export const Search = createLucideIcon('search', [['circle', { cx: '11', cy: '11', r: '8', key: 'k1' }], ['path', { d: 'm21 21-4.3-4.3', key: 'k2' }]])

export { ArrowLeft, ArrowRight, ChevronDown, ChevronRight, Plus, RefreshCw, Shield, ShieldCheck, X } from 'lucide-react'
