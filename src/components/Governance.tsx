import { ArrowUpRight } from 'lucide-react'
import type { GovernanceItem } from '../types'
import { icon, TONE } from '../lib/icons'
import { Pill, SectionHeader } from './ui'

export default function Governance({ items, onManage }: { items: GovernanceItem[]; onManage: () => void }) {
  return (
    <div className="card p-6">
      <SectionHeader
        eyebrow="Guardrails"
        title="Governance & AI Policy Status"
        right={
          <button onClick={onManage} className="flex items-center gap-1 text-xs font-semibold text-brand hover:underline">
            Manage policies <ArrowUpRight size={14} />
          </button>
        }
      />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((g) => {
          const Icon = icon(g.icon)
          const t = TONE[g.tone]
          return (
            <div
              key={g.id}
              className="group relative overflow-hidden rounded-2xl border border-line bg-raised/50 p-4 transition duration-300 hover:-translate-y-0.5 hover:shadow-card"
            >
              <span className={`absolute inset-y-0 left-0 w-1 ${t.dot}`} />
              <div className="flex items-start justify-between gap-3">
                <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${t.soft} ${t.text}`}>
                  <Icon size={19} />
                </span>
                <Pill tone={g.tone}>{g.status}</Pill>
              </div>
              <div className="mt-3 text-[13.5px] font-semibold">{g.label}</div>
              <div className="mt-0.5 text-xs text-muted">{g.detail}</div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
