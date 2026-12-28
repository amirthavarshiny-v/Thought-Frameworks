import { ArrowRight } from 'lucide-react'
import type { QuickAction } from '../types'
import { icon } from '../lib/icons'

export default function QuickActions({ actions, onRun }: { actions: QuickAction[]; onRun: (a: QuickAction) => void }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
      {actions.map((a) => {
        const Icon = icon(a.icon)
        const primary = a.primary
        return (
          <button
            key={a.id}
            onClick={() => onRun(a)}
            className={`group relative flex min-h-[148px] flex-col justify-between overflow-hidden rounded-3xl border p-5 text-left transition duration-300 hover:-translate-y-1 ${
              primary
                ? 'border-transparent bg-gradient-to-br from-brand to-[rgb(var(--brand)/0.72)] text-white shadow-lift dark:text-[#0b0a12]'
                : 'border-line bg-surface shadow-card hover:shadow-lift'
            }`}
          >
            {primary && <div className="absolute -right-8 -top-10 h-32 w-32 rounded-full bg-white/20 blur-2xl" />}
            <div className="flex items-start justify-between">
              <span
                className={`flex h-11 w-11 items-center justify-center rounded-2xl ${
                  primary ? 'bg-white/20' : 'bg-brand/10 text-brand'
                }`}
              >
                <Icon size={21} strokeWidth={2.2} />
              </span>
              <ArrowRight
                size={18}
                className={`-translate-x-1 opacity-0 transition duration-300 group-hover:translate-x-0 group-hover:opacity-100 ${
                  primary ? '' : 'text-brand'
                }`}
              />
            </div>
            <div>
              <div className="font-display text-[15px] font-semibold leading-snug">{a.title}</div>
              <div className={`mt-1 text-xs leading-relaxed ${primary ? 'opacity-80' : 'text-muted'}`}>{a.hint}</div>
            </div>
          </button>
        )
      })}
    </div>
  )
}
