import { Plus, RefreshCw } from 'lucide-react'
import type { Integration, IntegrationStatus, Tone } from '../types'
import { IntegrationMark, Pill, SectionHeader } from './ui'

const TONE_OF: Record<IntegrationStatus, Tone> = {
  Connected: 'ok',
  'Attention Required': 'warn',
  Disconnected: 'danger',
}

export default function IntegrationsHealth({
  items,
  onFix,
  onAdd,
}: {
  items: Integration[]
  onFix: (id: string) => void
  onAdd: () => void
}) {
  const ok = items.filter((i) => i.status === 'Connected').length
  const warn = items.filter((i) => i.status === 'Attention Required').length
  const down = items.filter((i) => i.status === 'Disconnected').length

  return (
    <div className="card h-full p-6">
      <SectionHeader
        eyebrow="Systems"
        title="Enterprise Integrations Health"
        right={
          <div className="hidden items-center gap-3 font-mono text-[11px] text-muted sm:flex">
            <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-ok" />{ok} live</span>
            <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-warn" />{warn} attention</span>
            <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-danger" />{down} down</span>
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {items.map((i) => {
          const needsFix = i.status !== 'Connected'
          return (
            <div
              key={i.id}
              className={`group relative flex flex-col gap-3 rounded-2xl border p-4 transition duration-300 hover:-translate-y-0.5 hover:shadow-card ${
                needsFix ? 'border-warn/40 bg-warn/[0.04]' : 'border-line bg-raised/50'
              } ${i.status === 'Disconnected' ? '!border-danger/40 !bg-danger/[0.04]' : ''}`}
            >
              <div className="flex items-center justify-between">
                <IntegrationMark id={i.id} size={34} />
                <Pill tone={TONE_OF[i.status]}>{i.status === 'Attention Required' ? 'Attention' : i.status}</Pill>
              </div>
              <div>
                <div className="font-display text-[15px] font-semibold">{i.name}</div>
                <div className="text-xs text-muted">{i.meta}</div>
              </div>
              <div className="mt-auto flex flex-col items-start gap-2">
                <span className={`font-mono text-[10.5px] ${i.status === 'Attention Required' ? 'text-warn' : 'text-muted'}`}>
                  {i.sync}
                </span>
                {needsFix && (
                  <button
                    onClick={() => onFix(i.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-ink px-2.5 py-1 text-[11px] font-semibold text-bg transition hover:opacity-85"
                  >
                    <RefreshCw size={12} />
                    {i.status === 'Disconnected' ? 'Reconnect' : 'Re-authorize'}
                  </button>
                )}
              </div>
            </div>
          )
        })}

        <button
          onClick={onAdd}
          className="flex min-h-[148px] flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line text-muted transition hover:border-brand/50 hover:bg-brand/5 hover:text-brand"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-raised">
            <Plus size={18} />
          </span>
          <span className="text-xs font-semibold">Add integration</span>
        </button>
      </div>
    </div>
  )
}
