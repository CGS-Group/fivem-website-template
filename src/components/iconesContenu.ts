// Composants des icônes choisies dans le contenu (cf. src/content/icones.ts).
// Les icônes déjà utilisées par le site gardent leur dessin figé (./icons).
import {
  Briefcase,
  Calendar,
  Camera,
  Car,
  Clock,
  Coins,
  Crown,
  Flame,
  Gamepad2,
  Gavel,
  Gem,
  Globe,
  Handshake,
  Heart,
  Lock,
  MapPin,
  Megaphone,
  Music,
  Siren,
  Skull,
  Sparkles,
  Swords,
  Target,
  Trophy,
  type LucideIcon,
} from 'lucide-react'
import { BookOpen, MessageSquare, Play, RefreshCw, Search, Shield, ShieldCheck, Star, Users, Zap } from './icons'
import type { NomIcone } from '../content/icones'

export const ICONES: Record<NomIcone, LucideIcon> = {
  zap: Zap,
  shield: Shield,
  'shield-check': ShieldCheck,
  users: Users,
  'refresh-cw': RefreshCw,
  'message-square': MessageSquare,
  star: Star,
  play: Play,
  'book-open': BookOpen,
  search: Search,
  heart: Heart,
  trophy: Trophy,
  car: Car,
  crown: Crown,
  gavel: Gavel,
  siren: Siren,
  swords: Swords,
  target: Target,
  flame: Flame,
  gem: Gem,
  'gamepad-2': Gamepad2,
  music: Music,
  calendar: Calendar,
  'map-pin': MapPin,
  clock: Clock,
  lock: Lock,
  briefcase: Briefcase,
  skull: Skull,
  sparkles: Sparkles,
  globe: Globe,
  coins: Coins,
  handshake: Handshake,
  megaphone: Megaphone,
  camera: Camera,
}

/** Icône d'un nom du contenu (repli : étoile, pour un nom inconnu). */
export function iconeContenu(nom: string): LucideIcon {
  return ICONES[nom as NomIcone] ?? Star
}
