import { Blocks, FolderKanban, ScrollText, UserCog, type LucideIcon } from 'lucide-react'
import type { ActivityItem, Tone } from '../types'
import { TONE } from '../lib/icons'
import { SectionHeader } from './ui'

const KIND: Record<ActivityItem['kind'], { icon: LucideIcon; tone: Tone }> = {
  project: { icon: FolderKanban, tone: 'brand' },
  integration: { icon: Blocks, tone: 'info' },
  user: { icon: UserCog, tone: 'ok' },
  policy: { icon: ScrollText, tone: 'warn' },
}

export default function ActivityFeed({ items }: { items: ActivityItem[] }) {
  return (
    <div className="card h-full p-6">
      <SectionHeader eyebrow="Audit trail" title="Organization Activity" />
      <ol className="relative space-y-1">
        <span className="absolute bottom-4 left-[19px] top-4 w-px bg-line" />
        {items.map((e) => {
          const k = KIND[e.kind]
          const t = TONE[k.tone]
          const Icon = k.icon
          return (
            <li key={e.id} className="relative flex gap-4 rounded-2xl py-2.5 pr-2 transition-colors hover:bg-raised/70">
              <span
                className={`relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-full ring-4 ring-surface ${t.soft} ${t.text}`}
              >
                <Icon size={17} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-semibold leading-snug">{e.text}</div>
                <div className="mt-0.5 text-xs text-muted">{e.who}</div>
              </div>
              <span className="shrink-0 pt-0.5 font-mono text-[10.5px] text-muted">{e.when}</span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
