import { Bell, Menu, Mic, Search } from 'lucide-react'
import { Avatar } from './ui'

interface Props {
  query: string
  onQuery: (q: string) => void
  onMenu: () => void
  onVoice: () => void
  voiceOpen: boolean
  unread: number
}

export default function Topbar({
  query,
  onQuery,
  onMenu,
  onVoice,
  voiceOpen,
  unread,
}: Props) {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg/75 backdrop-blur-xl">
      <div className="mx-auto flex h-[76px] max-w-[1480px] items-center gap-3 px-4 sm:px-8">
        <button
          onClick={onMenu}
          className="icon-btn lg:hidden"
          aria-label="Open menu"
        >
          <Menu size={18} />
        </button>

        <div className="hidden min-w-0 items-center gap-2 text-[13px] font-semibold text-muted md:flex">
          <span className="truncate">Thought Frameworks</span>
          <span className="text-line">/</span>
          <span className="truncate text-ink">
            Control Center
          </span>
        </div>

        <label className="group relative ml-auto flex h-10 w-full max-w-md items-center gap-2 rounded-xl border border-line bg-surface px-3 text-muted transition focus-within:border-brand/60 focus-within:ring-4 focus-within:ring-brand/10">
          <Search size={16} />

          <input
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            placeholder="Search projects, owners, units…"
            className="min-w-0 flex-1 bg-transparent text-[13px] font-medium text-ink outline-none placeholder:text-muted"
            aria-label="Search projects"
          />
        </label>

        <button
          onClick={onVoice}
          className={`icon-btn ${
            voiceOpen
              ? '!border-brand/50 !bg-brand/10 !text-brand'
              : ''
          }`}
          aria-label="Voice notes"
          aria-pressed={voiceOpen}
        >
          <Mic size={18} />
        </button>

        <button
          className="icon-btn relative hidden sm:inline-flex"
          aria-label="Notifications"
        >
          <Bell size={18} />

          {unread > 0 && (
            <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-1 font-mono text-[10px] font-medium text-white">
              {unread}
            </span>
          )}
        </button>

        <div className="hidden items-center gap-2.5 border-l border-line pl-4 sm:flex">
          <Avatar name="Org Admin" size={36} />
        </div>
      </div>
    </header>
  )
}