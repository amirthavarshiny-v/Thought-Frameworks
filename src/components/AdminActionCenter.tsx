import { Check, PartyPopper } from 'lucide-react'
import type { AdminAction } from '../types'
import { icon, TONE } from '../lib/icons'
import { SectionHeader } from './ui'

export default function AdminActionCenter({
  actions,
  onResolve,
}: {
  actions: AdminAction[]
  onResolve: (id: string) => void
}) {
  return (
    <div className="card flex h-full flex-col p-6">
      <SectionHeader
        eyebrow="Needs you"
        title="Admin Action Center"
        right={
          <span className="tabular flex h-7 min-w-7 items-center justify-center rounded-full bg-danger px-2 font-mono text-xs font-medium text-white">
            {actions.length}
          </span>
        }
      />

      {actions.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-line py-12 text-center">
          <PartyPopper className="text-ok" size={28} />
          <div className="font-display text-base font-semibold">All caught up</div>
          <p className="max-w-[220px] text-xs text-muted">Nothing is waiting on an administrator right now.</p>
        </div>
      ) : (
        <ul className="-mx-2 flex-1 space-y-1 overflow-y-auto pr-1">
          {actions.map((a) => {
            const Icon = icon(a.icon)
            const t = TONE[a.tone]
            return (
              <li
                key={a.id}
                className="group flex items-center gap-3 rounded-2xl px-2 py-2.5 transition-colors hover:bg-raised"
              >
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${t.soft} ${t.text}`}>
                  <Icon size={18} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-semibold">{a.title}</div>
                  <div className="truncate text-xs text-muted">{a.detail}</div>
                </div>
                <span className="font-mono text-[10.5px] text-muted group-hover:hidden">{a.age}</span>
                <button
                  onClick={() => onResolve(a.id)}
                  className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-ok/10 text-ok transition hover:bg-ok hover:text-white group-hover:flex focus-visible:flex"
                  aria-label={`Mark resolved: ${a.title}`}
                >
                  <Check size={16} strokeWidth={2.6} />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
