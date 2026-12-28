import type { UsersAccess as UA } from '../types'
import { icon, TONE } from '../lib/icons'
import { useCountUp } from '../lib/hooks'
import { SectionHeader } from './ui'

const SEGMENT = ['bg-brand', 'bg-accent', 'bg-info', 'bg-line']

export default function UsersAccess({ data }: { data: UA }) {
  const total = useCountUp(data.total.value)
  const sum = data.roleMix.reduce((s, r) => s + r.value, 0)

  return (
    <div className="card h-full p-6">
      <SectionHeader eyebrow="People" title="Users & Access" />

      <div className="flex items-end justify-between">
        <div>
          <div className="tabular font-display text-6xl font-semibold leading-none tracking-tight">{total}</div>
          <div className="mt-2 text-[13px] font-semibold">Total users</div>
        </div>
        <span className="rounded-full bg-ok/10 px-2.5 py-1 font-mono text-[11px] font-medium text-ok">{data.total.delta}</span>
      </div>

      {/* role mix */}
      <div className="mt-6">
        <div className="flex h-3 w-full gap-1 overflow-hidden rounded-full">
          {data.roleMix.map((r, i) => (
            <div
              key={r.label}
              className={`${SEGMENT[i % SEGMENT.length]} h-full rounded-full transition-all duration-700`}
              style={{ width: `${(r.value / sum) * 100}%` }}
              title={`${r.label}: ${r.value}`}
            />
          ))}
        </div>
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
          {data.roleMix.map((r, i) => (
            <li key={r.label} className="flex items-center gap-1.5 text-xs text-muted">
              <i className={`h-2 w-2 rounded-full ${SEGMENT[i % SEGMENT.length]}`} />
              {r.label} <b className="tabular font-mono font-medium text-ink">{r.value}</b>
            </li>
          ))}
        </ul>
      </div>

      <ul className="mt-6 divide-y divide-line">
        {data.rows.map((r) => {
          const Icon = icon(r.icon)
          const t = TONE[r.tone]
          return (
            <li key={r.id} className="flex items-center gap-3 py-3">
              <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${t.soft} ${t.text}`}>
                <Icon size={17} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-semibold">{r.label}</div>
                <div className="text-xs text-muted">{r.note}</div>
              </div>
              <div className="tabular font-display text-2xl font-semibold">{r.value}</div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
