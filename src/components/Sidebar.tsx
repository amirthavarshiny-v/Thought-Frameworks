

import {
  ClipboardCheck,
  Cloud,
  CloudUpload,
  FileText,
  FolderKanban,
  Figma,
  Fingerprint,
  LayoutDashboard,
  KanbanSquare,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Users,
  WandSparkles,
  X,
  type LucideIcon,
} from 'lucide-react'
import { Logo } from './ui'

interface NavItem {
  id: string
  label: string
  icon: LucideIcon
  target: string
  badge?: number
}

interface Props {
  collapsed: boolean
  onToggle: () => void
  mobileOpen: boolean
  onClose: () => void
  active: string
  onNavigate: (id: string, target: string) => void
  badges: Partial<Record<string, number>>
}

export default function Sidebar({
  collapsed,
  onToggle,
  mobileOpen,
  onClose,
  active,
  onNavigate,
  badges,
}: Props) {
  const items: NavItem[] = [
    {
      id: 'control',
      label: 'Control Center',
      icon: LayoutDashboard,
      target: 'top',
    },
    {
      id: 'org',
      label: 'Organization Structure',
      icon: Network,
      target: 'org',
    },
    {
      id: 'users',
      label: 'Users & Roles',
      icon: Users,
      target: 'users',
      badge: badges.users,
    },
    {
      id: 'projects',
      label: 'Projects',
      icon: FolderKanban,
      target: 'projects',
      badge: badges.projects,
    },
    {
      id: 'test-scenarios',
      label: 'Test Scenarios',
      icon: FileText,
      target: 'test-scenarios',
    },
    {
      id: 'test-cases',
      label: 'Test Cases',
      icon: ClipboardCheck,
      target: 'test-cases',
    },
    {
      id: 'jira',
      label: 'Jira',
      icon: KanbanSquare,
      target: 'jira',
    },
    {
      id: 'testrail',
      label: 'TestRail',
      icon: CloudUpload,
      target: 'testrail',
    },
    {
      id: 'browserstack',
      label: 'BrowserStack',
      icon: Cloud,
      target: 'browserstack',
    },
    {
      id: 'figma-workspace',
      label: 'Figma Workspace',
      icon: Figma,
      target: 'figma-workspace',
    },
    {
      id: 'ai-prototype',
      label: 'AI Prototype Generator',
      icon: WandSparkles,
      target: 'ai-prototype',
    },
    {
      id: 'security',
      label: 'Security & Audit',
      icon: Fingerprint,
      target: 'security',
    },
    {
      id: 'settings',
      label: 'Settings',
      icon: Settings,
      target: 'settings',
    },
  ]

  const compact = collapsed && !mobileOpen

  return (
    <>
      <div
        onClick={onClose}
        className={`fixed inset-0 z-40 bg-ink/40 backdrop-blur-sm transition-opacity lg:hidden ${
          mobileOpen
            ? 'opacity-100'
            : 'pointer-events-none opacity-0'
        }`}
      />

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex flex-col border-r border-line bg-surface/90 backdrop-blur-xl transition-[width,transform] duration-300 ease-out lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        } ${compact ? 'w-[84px]' : 'w-[272px]'}`}
      >
        <div
          className={`flex h-[76px] items-center ${
            compact
              ? 'justify-center'
              : 'justify-between px-5'
          }`}
        >
          <Logo compact={compact} />

          <button
            onClick={onClose}
            className="icon-btn lg:hidden"
            aria-label="Close menu"
          >
            <X size={18} />
          </button>
        </div>

        <nav
          className="flex-1 space-y-1 overflow-y-auto px-3 py-2"
          aria-label="Primary"
        >
          {!compact && (
            <div className="eyebrow px-3 pb-2 pt-1">
              Workspace
            </div>
          )}

          {items.map((it) => {
            const on = active === it.id
            const Icon = it.icon

            return (
              <button
                key={it.id}
                title={compact ? it.label : undefined}
                onClick={() => onNavigate(it.id, it.target)}
                aria-current={on ? 'page' : undefined}
                className={`group relative flex w-full items-center gap-3 rounded-2xl py-2.5 text-left text-[13.5px] font-semibold transition-colors duration-200 ${
                  compact ? 'justify-center px-0' : 'px-3'
                } ${
                  on
                    ? 'bg-brand/10 text-brand'
                    : 'text-muted hover:bg-raised hover:text-ink'
                }`}
              >
                {on && (
                  <span className="absolute left-0 top-1/2 h-6 w-1 -translate-y-1/2 rounded-r-full bg-brand" />
                )}

                <Icon
                  size={19}
                  strokeWidth={on ? 2.3 : 1.9}
                  className="shrink-0"
                />

                {!compact && (
                  <span className="flex-1 truncate">
                    {it.label}
                  </span>
                )}

                {!compact && it.badge ? (
                  <span className="rounded-full bg-accent/15 px-2 py-0.5 font-mono text-[10.5px] font-medium text-accent">
                    {it.badge}
                  </span>
                ) : null}
              </button>
            )
          })}
        </nav>

        <div className="space-y-3 p-3">
          {!compact && (
            <div className="relative overflow-hidden rounded-2xl border border-line bg-raised p-4">
              <div className="absolute -right-6 -top-6 h-20 w-20 rounded-full bg-brand/20 blur-2xl" />

              <div className="eyebrow">Workspace</div>
              <div className="mt-1 font-display text-[15px] font-semibold">
                Thought Frameworks
              </div>
              <div className="mt-1 text-xs text-muted">
                Quality engineering platform
              </div>
            </div>
          )}

          <button
            onClick={onToggle}
            className="hidden w-full items-center justify-center gap-2 rounded-xl border border-line py-2 text-xs font-semibold text-muted transition hover:bg-raised hover:text-ink lg:flex"
            aria-label={
              collapsed ? 'Expand sidebar' : 'Collapse sidebar'
            }
          >
            {collapsed ? (
              <PanelLeftOpen size={16} />
            ) : (
              <PanelLeftClose size={16} />
            )}
          </button>
        </div>
      </aside>
    </>
  )
}