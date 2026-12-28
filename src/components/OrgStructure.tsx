import { ArrowUpRight, FolderKanban, Network } from 'lucide-react'
import type { OrgStructure as OS } from '../types'
import { icon } from '../lib/icons'
import { useCountUp } from '../lib/hooks'
import { SectionHeader } from './ui'

export default function OrgStructure({ data, onManage }: { data: OS; onManage: () => void }) {
  const projects = useCountUp(data.projects)

  return (
    <div className="card h-full p-6">
      <SectionHeader
        eyebrow="Hierarchy"
        title="Organization Structure"
        right={
          <button onClick={onManage} className="flex items-center gap-1 text-xs font-semibold text-brand hover:underline">
            Manage structure <ArrowUpRight size={14} />
          </button>
        }
      />

      <div className="flex flex-col items-stretch">
        {/* root */}
        <div className="mx-auto flex items-center gap-3 rounded-2xl bg-gradient-to-br from-brand to-accent px-5 py-3 text-white shadow-lift dark:text-[#0b0a12]">
          <Network size={20} />
          <div className="font-display text-[15px] font-semibold">{data.name}</div>
        </div>
        <span className="mx-auto h-6 w-px bg-line" />

        {/* branches */}
        <div className="relative grid grid-cols-3 gap-3 pt-6">
          <span className="absolute left-[16.66%] right-[16.66%] top-0 h-px bg-line" />
          {data.branches.map((b) => {
            const Icon = icon(b.icon)
            return (
              <div key={b.id} className="relative pb-6">
                <span className="absolute -top-6 left-1/2 h-6 w-px bg-line" />
                <div className="flex h-full flex-col items-center gap-2 rounded-2xl border border-line bg-raised/60 p-4 text-center transition hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-card">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand/10 text-brand">
                    <Icon size={19} />
                  </span>
                  <div className="text-[13px] font-semibold leading-tight">{b.label}</div>
                  <div className="text-xs text-muted">
                    <b className="tabular font-display text-lg font-semibold text-ink">{b.count}</b> {b.unit}
                  </div>
                </div>
                <span className="absolute bottom-0 left-1/2 h-6 w-px bg-line" />
              </div>
            )
          })}
        </div>
        <span className="mx-[16.66%] h-px bg-line" />
        <span className="mx-auto h-6 w-px bg-line" />

        {/* projects */}
        <div className="flex items-center justify-between rounded-2xl border border-line bg-surface px-5 py-4 shadow-card">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-ok/10 text-ok">
              <FolderKanban size={19} />
            </span>
            <div>
              <div className="text-[13px] font-semibold">Projects</div>
              <div className="text-xs text-muted">Across every portfolio</div>
            </div>
          </div>
          <div className="tabular font-display text-4xl font-semibold tracking-tight">{projects}</div>
        </div>
      </div>
    </div>
  )
}
