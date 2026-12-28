import { useMemo, useState } from 'react'
import { ArrowUpRight, CircleCheck, SearchX } from 'lucide-react'
import type { Project, SetupStatus, Tone } from '../types'
import { Avatar, IntegrationMark, Pill, SectionHeader } from './ui'

const FILTERS: ('All' | SetupStatus)[] = ['All', 'Active', 'Ready to Activate', 'Needs Review']
const SETUP_TONE: Record<SetupStatus, Tone> = {
  Active: 'ok',
  'Ready to Activate': 'brand',
  'Needs Review': 'warn',
}

export default function ProjectTable({
  projects,
  query,
  onActivate,
  onReview,
}: {
  projects: Project[]
  query: string
  onActivate: (id: string) => void
  onReview: (p: Project) => void
}) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('All')

  const counts = useMemo(() => {
    const c: Record<string, number> = { All: projects.length }
    for (const p of projects) c[p.setup] = (c[p.setup] ?? 0) + 1
    return c
  }, [projects])

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return projects.filter((p) => {
      if (filter !== 'All' && p.setup !== filter) return false
      if (!q) return true
      return [p.name, p.unit, p.owner ?? 'unassigned'].some((s) => s.toLowerCase().includes(q))
    })
  }, [projects, filter, query])

  return (
    <div className="card h-full p-6">
      <SectionHeader
        eyebrow="Provisioning"
        title="Project Setup Status"
        right={
          <button
  type="button"
  onClick={() => window.location.hash = 'projects'}
  className="hidden items-center gap-1 text-xs font-semibold text-brand-600"
>
  View all projects <ArrowUpRight size={14} />
</button>
        }
      />

      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Filter projects by setup status">
        {FILTERS.map((f) => {
          const on = f === filter
          return (
            <button
              key={f}
              role="tab"
              aria-selected={on}
              onClick={() => setFilter(f)}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                on ? 'border-brand bg-brand text-white dark:text-[#0b0a12]' : 'border-line text-muted hover:bg-raised hover:text-ink'
              }`}
            >
              {f}
              <span className={`ml-1.5 font-mono ${on ? 'opacity-80' : 'opacity-60'}`}>{counts[f] ?? 0}</span>
            </button>
          )
        })}
      </div>

      <div className="-mx-2 overflow-x-auto">
        <table className="w-full min-w-[720px] border-separate border-spacing-0 text-left">
          <thead>
            <tr className="eyebrow">
              <th className="px-3 py-2.5 font-medium">Project</th>
              <th className="px-3 py-2.5 font-medium">Owner</th>
              <th className="px-3 py-2.5 font-medium">Setup</th>
              <th className="px-3 py-2.5 font-medium">Integrations</th>
              <th className="px-3 py-2.5 font-medium">State</th>
              <th className="px-3 py-2.5" />
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id} className="group transition-colors hover:bg-raised/70">
                <td className="rounded-l-2xl border-t border-line px-3 py-3.5">
                  <div className="text-[13.5px] font-semibold">{p.name}</div>
                  <div className="text-xs text-muted">{p.unit}</div>
                </td>
                <td className="border-t border-line px-3 py-3.5">
                  {p.owner ? (
                    <div className="flex items-center gap-2 text-[13px] font-medium">
                      <Avatar name={p.owner} size={26} /> {p.owner}
                    </div>
                  ) : (
                    <Pill tone="danger">Unassigned</Pill>
                  )}
                </td>
                <td className="border-t border-line px-3 py-3.5">
                  <Pill tone={SETUP_TONE[p.setup]}>{p.setup}</Pill>
                </td>
                <td className="border-t border-line px-3 py-3.5">
                  <div className="flex -space-x-1.5">
                    {p.integrations.map((i) => (
                      <span key={i} className="rounded-lg ring-2 ring-surface group-hover:ring-raised">
                        <IntegrationMark id={i} size={26} />
                      </span>
                    ))}
                  </div>
                </td>
                <td className="border-t border-line px-3 py-3.5">
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                      p.activation === 'Active' ? 'text-ok' : 'text-muted'
                    }`}
                  >
                    {p.activation === 'Active' ? <CircleCheck size={14} /> : <i className="h-2 w-2 rounded-full border-2 border-muted" />}
                    {p.activation}
                  </span>
                </td>
                <td className="rounded-r-2xl border-t border-line whitespace-nowrap px-3 py-3.5 text-right">
                  {p.setup === 'Ready to Activate' ? (
                    <button onClick={() => onActivate(p.id)} className="btn-primary !px-3 !py-1.5 !text-xs">
                      Activate
                    </button>
                  ) : p.setup === 'Needs Review' ? (
                    <button onClick={() => onReview(p)} className="btn-ghost !px-3 !py-1.5 !text-xs">
                      {p.owner ? 'Review' : 'Assign owner'}
                    </button>
                  ) : (
                    <span className="text-xs font-semibold text-muted">Live</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {rows.length === 0 && (
          <div className="flex flex-col items-center gap-2 py-12 text-center text-muted">
            <SearchX size={26} />
            <div className="text-sm font-semibold text-ink">No projects match</div>
            <div className="text-xs">Try a different filter or clear the search.</div>
          </div>
        )}
      </div>
    </div>
  )
}
