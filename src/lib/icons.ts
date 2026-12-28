import {
  Bot,
  Building2,
  CalendarClock,
  Crown,
  Database,
  FileCheck2,
  FolderKanban,
  Gauge,
  KeyRound,
  Layers,
  Lock,
  Mail,
  Network,
  Plug,
  Plus,
  ScrollText,
  ShieldCheck,
  Handshake,
  TriangleAlert,
  UserCog,
  UserRoundCheck,
  Users,
  Blocks,
  type LucideIcon,
} from 'lucide-react'
import type { Tone } from '../types'

export const ICONS: Record<string, LucideIcon> = {
  projects: FolderKanban,
  users: Users,
  plug: Plug,
  alert: TriangleAlert,
  plus: Plus,
  integrations: Blocks,
  governance: ShieldCheck,
  org: Network,
  owner: UserCog,
  key: KeyRound,
  policy: ScrollText,
  crown: Crown,
  mail: Mail,
  clock: CalendarClock,
  building: Building2,
  customers: Handshake,
  layers: Layers,
  approval: UserRoundCheck,
  bot: Bot,
  gauge: Gauge,
  database: Database,
  audit: FileCheck2,
  lock: Lock,
}

export const icon = (key: string): LucideIcon => ICONS[key] ?? FolderKanban

/** Tailwind class bundles per tone (text, soft background, solid dot). */
export const TONE: Record<Tone, { text: string; soft: string; dot: string; ring: string }> = {
  brand: { text: 'text-brand', soft: 'bg-brand/10', dot: 'bg-brand', ring: 'ring-brand/25' },
  ok: { text: 'text-ok', soft: 'bg-ok/10', dot: 'bg-ok', ring: 'ring-ok/25' },
  warn: { text: 'text-warn', soft: 'bg-warn/10', dot: 'bg-warn', ring: 'ring-warn/25' },
  danger: { text: 'text-danger', soft: 'bg-danger/10', dot: 'bg-danger', ring: 'ring-danger/25' },
  info: { text: 'text-info', soft: 'bg-info/10', dot: 'bg-info', ring: 'ring-info/25' },
}
