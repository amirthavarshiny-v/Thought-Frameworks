import { useId } from 'react'
import { ArrowUpRight, Minus } from 'lucide-react'
import type { Stat } from '../types'
import { icon, TONE } from '../lib/icons'
import { useCountUp } from '../lib/hooks'

function Sparkline({ data, className }: { data: number[]; className: string }) {
  const id = useId()
  const w = 120
  const h = 40
  const min = Math.min(...data)
  const max = Math.max(...data)
  const span = max - min || 1
  const pts = data.map((v, i) => [(i / (data.length - 1)) * w, h - 4 - ((v - min) / span) * (h - 10)] as const)
  const line = pts
    .map(([x, y], i) => {
      if (i === 0) return `M${x},${y}`
      const [px, py] = pts[i - 1]
      const cx = (px + x) / 2
      return `C${cx},${py} ${cx},${y} ${x},${y}`
    })
    .join(' ')
  const last = pts[pts.length - 1]
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={`h-10 w-full ${className}`} preserveAspectRatio="none" aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="currentColor" stopOpacity="0.28" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L${w},${h} L0,${h} Z`} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <circle cx={last[0]} cy={last[1]} r="3" fill="currentColor" />
    </svg>
  )
}

function StatCard({ stat }: { stat: Stat }) {
  const Icon = icon(stat.icon)
  const t = TONE[stat.tone]
  const shown = useCountUp(stat.value)
  return (
    <div className="card group relative overflow-hidden p-5 transition duration-300 hover:-translate-y-1 hover:shadow-lift">
      <div className="flex items-start justify-between">
        <div className={`flex h-11 w-11 items-center justify-center rounded-2xl ${t.soft} ${t.text}`}>
          <Icon size={21} />
        </div>
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-1 font-mono text-[11px] font-medium ${
            stat.dir === 'up' ? `${t.soft} ${t.text}` : 'bg-line/60 text-muted'
          }`}
        >
          {stat.dir === 'up' ? <ArrowUpRight size={12} /> : <Minus size={12} />}
          {stat.delta}
        </span>
      </div>
      <div className="mt-5 flex items-end justify-between gap-4">
        <div>
          <div className="tabular font-display text-[44px] font-semibold leading-none tracking-tight">{shown}</div>
          <div className="mt-2 text-[13px] font-semibold">{stat.label}</div>
          <div className="text-xs text-muted">{stat.period}</div>
        </div>
        <div className="w-[42%] pb-1">
          <Sparkline data={stat.trend} className={t.text} />
        </div>
      </div>
    </div>
  )
}

export default function StatCards({ stats }: { stats: Stat[] }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {stats.map((s) => (
        <StatCard key={s.id} stat={s} />
      ))}
    </div>
  )
}
