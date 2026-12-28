import type { CSSProperties, ReactNode } from 'react'
import { TONE } from '../lib/icons'
import type { Tone } from '../types'


export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <img
        src="/data/thought-logo.webp"
        alt="Thought Frameworks Logo"
        className="h-[38px] w-[38px] shrink-0 object-contain rounded-lg"
      />

      {!compact && (
        <div className="leading-none">
          <div className="font-display text-[17px] font-semibold tracking-tight">
            Thought
          </div>
          <div className="mt-0.5 font-display text-[17px] font-semibold tracking-tight text-muted">
            Frameworks
          </div>
        </div>
      )}
    </div>
  )
}


export function Pill({ tone, children, className = '' }: { tone: Tone; children: ReactNode; className?: string }) {
  const t = TONE[tone]
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold ${t.soft} ${t.text} ${className}`}
    >
      <i className={`h-1.5 w-1.5 rounded-full ${t.dot}`} />
      {children}
    </span>
  )
}

export function SectionHeader({
  eyebrow,
  title,
  right,
}: {
  eyebrow?: string
  title: string
  right?: ReactNode
}) {
  return (
    <div className="mb-5 flex items-end justify-between gap-4">
      <div>
        {eyebrow && <div className="eyebrow mb-1.5">{eyebrow}</div>}
        <h2 className="font-display text-xl font-semibold tracking-tight">{title}</h2>
      </div>
      {right}
    </div>
  )
}

const MARKS: Record<string, { label: string; bg: string; fg: string }> = {
  jira: { label: 'Ji', bg: '#2684ff', fg: '#fff' },
  azure: { label: 'Az', bg: '#0078d4', fg: '#fff' },
  github: { label: 'Gh', bg: '#24292f', fg: '#fff' },
  teams: { label: 'Tm', bg: '#6264a7', fg: '#fff' },
  meet: { label: 'Mt', bg: '#00897b', fg: '#fff' },
  jenkins: { label: 'Jk', bg: '#d33833', fg: '#fff' },
  servicenow: { label: 'Sn', bg: '#62d84e', fg: '#0f2a0b' },
}

export function IntegrationMark({ id, size = 28 }: { id: string; size?: number }) {
  const m = MARKS[id] ?? { label: id.slice(0, 2), bg: '#64748b', fg: '#fff' }
  const style: CSSProperties = {
    width: size,
    height: size,
    background: m.bg,
    color: m.fg,
    fontSize: size * 0.38,
  }
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-lg font-display font-bold tracking-tight"
      style={style}
      title={id}
    >
      {m.label}
    </span>
  )
}

export function Avatar({ name, size = 28 }: { name: string; size?: number }) {
  const initials = name
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
  let h = 0
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full font-display font-semibold text-white"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.38,
        background: `linear-gradient(135deg, hsl(${h} 70% 55%), hsl(${(h + 40) % 360} 70% 45%))`,
      }}
    >
      {initials}
    </span>
  )
}

export function Reveal({ index = 0, className = '', children, id }: { index?: number; className?: string; children: ReactNode; id?: string }) {
  return (
    <section id={id} className={`animate-fade-up scroll-mt-24 ${className}`} style={{ animationDelay: `${index * 70}ms` }}>
      {children}
    </section>
  )
}

export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div
      className={`animate-shimmer rounded-3xl bg-[linear-gradient(110deg,rgb(var(--line)/0.5)_30%,rgb(var(--line)/0.9)_50%,rgb(var(--line)/0.5)_70%)] bg-[length:200%_100%] ${className}`}
    />
  )
}
