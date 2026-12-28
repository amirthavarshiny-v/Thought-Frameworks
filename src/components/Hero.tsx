import { Plus, Sparkles } from 'lucide-react'
import { useCountUp } from '../lib/hooks'

function HealthRing({ score }: { score: number }) {
  const shown = useCountUp(score, 1200)
  const r = 44
  const c = 2 * Math.PI * r
  return (
    <div className="relative h-[116px] w-[116px] shrink-0">
      <svg viewBox="0 0 108 108" className="-rotate-90">
        <circle cx="54" cy="54" r={r} fill="none" stroke="rgb(var(--line))" strokeWidth="9" />
        <circle
          cx="54"
          cy="54"
          r={r}
          fill="none"
          stroke="url(#ring)"
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - score / 100)}
          style={{ transition: 'stroke-dashoffset 1.2s cubic-bezier(.22,1,.36,1)' }}
        />
        <defs>
          <linearGradient id="ring" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="rgb(var(--ok))" />
            <stop offset="1" stopColor="rgb(var(--info))" />
          </linearGradient>
        </defs>
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <div className="tabular font-display text-3xl font-semibold leading-none">{shown}</div>
        <div className="eyebrow mt-1">Health</div>
      </div>
    </div>
  )
}

export default function Hero({ org, score, onCreate }: { org: string; score: number; onCreate: () => void }) {
  const today = new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

  return (
    <div className="card relative overflow-hidden p-6 sm:p-9">
      {/* decorative lattice */}
      <svg className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.55]" aria-hidden>
        <defs>
          <pattern id="dots" width="22" height="22" patternUnits="userSpaceOnUse">
            <circle cx="1.5" cy="1.5" r="1.1" fill="rgb(var(--line))" />
          </pattern>
          <linearGradient id="fade" x1="0" x2="1">
            <stop offset="0" stopColor="white" stopOpacity="0" />
            <stop offset="1" stopColor="white" stopOpacity="1" />
          </linearGradient>
          <mask id="m">
            <rect width="100%" height="100%" fill="url(#fade)" />
          </mask>
        </defs>
        <rect width="100%" height="100%" fill="url(#dots)" mask="url(#m)" />
      </svg>
      <div className="pointer-events-none absolute -right-24 -top-28 h-72 w-72 rounded-full bg-brand/20 blur-3xl" />

      <div className="relative flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
        <div className="max-w-2xl">
          <div className="eyebrow flex items-center gap-2">
            <Sparkles size={13} className="text-accent" />
            {today}
          </div>
          <h1 className="mt-3 font-display text-4xl font-semibold leading-[1.05] tracking-tight sm:text-5xl">
            Organization <span className="bg-gradient-to-r from-brand to-accent bg-clip-text text-transparent">Control Center</span>
          </h1>
          <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-muted">
            One calm place to run {org}: provision projects, steer access, keep integrations healthy and hold every AI
            decision to your governance standards.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button onClick={onCreate} className="btn-primary !px-5 !py-2.5">
              <Plus size={16} strokeWidth={2.6} /> New project
            </button>
            <a href="#projects" className="btn-ghost !px-5 !py-2.5">
              Review setup status
            </a>
          </div>
        </div>

        <div className="flex items-center gap-5 rounded-3xl border border-line bg-raised/70 p-5 backdrop-blur">
          <HealthRing score={score} />
          <div className="max-w-[170px]">
            <div className="eyebrow">Governance health</div>
            <div className="mt-1.5 font-display text-lg font-semibold leading-tight">Looking strong</div>
            <p className="mt-1 text-xs leading-relaxed text-muted">Audit compliant, one security recommendation open.</p>
          </div>
        </div>
      </div>
    </div>
  )
}
