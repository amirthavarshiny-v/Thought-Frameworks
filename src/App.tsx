



import "./index.css";
import { useCallback, useEffect, useRef, useState } from 'react'
import { RotateCw, WifiOff } from 'lucide-react'
import type { DashboardData, QuickAction } from './types'
import {
  activateProject as apiActivateProject,
  createProject,
  errorMessage,
  fetchDashboard,
  resolveAdminAction,
} from './lib/api'

import Sidebar from './components/Sidebar'
import Topbar from './components/Topbar'
import Hero from './components/Hero'
import StatCards from './components/StatCards'
import QuickActions from './components/QuickActions'
import AdminActionCenter from './components/AdminActionCenter'
import ProjectTable from './components/ProjectTable'
import UsersAccess from './components/UsersAccess'
import OrgStructure from './components/OrgStructure'
import ActivityFeed from './components/ActivityFeed'
import CreateProjectModal from './components/CreateProjectModal'
import VoiceDock from './components/VoiceDock'
import SecurityOverview from './components/securityOverview'
import LoginActivity from './components/LoginActivity'
import AuditLogs from './components/AuditLogs'
import SecurityAlerts from './components/SecurityAlerts'
import TestCaseAgent from './components/TestCaseAgent';
import TestRailPage from './components/TestRailPage'
import BrowserStackPage from './components/BrowserStackPage'
import TestScenarioGenerator from './components/TestScenarioGenerator'
import JiraBoard from './components/JiraBoard'
import AIPrototypeGenerator from './components/AIPrototypeGenerator'
import FigmaWorkspace from './components/FigmaWorkspace'
import { Reveal, Skeleton } from './components/ui'
import LoginPage from './components/login/App'

function DashboardApp() {
  const [data, setData] = useState<DashboardData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [collapsed, setCollapsed] = useState(false)
  const [mobileNav, setMobileNav] = useState(false)
  const [active, setActive] = useState(() => {
    const params = new URLSearchParams(window.location.search)
    return params.has('jira_connected') || params.has('jira_error') ? 'test-scenarios' : 'control'
  })
  const [voiceOpen, setVoiceOpen] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [newProjectOpen, setNewProjectOpen] = useState(false)
  const [auditVersion, setAuditVersion] = useState(0)

  const pending = useRef(false)

  const load = useCallback(() => {
    const ctrl = new AbortController()
    setError(null)

    fetchDashboard(ctrl.signal)
      .then(setData)
      .catch((e: unknown) => {
        if ((e as Error).name !== 'AbortError') {
          setError((e as Error).message)
        }
      })

    return () => ctrl.abort()
  }, [])

  useEffect(() => load(), [load])

  const refresh = useCallback(async () => {
    setData(await fetchDashboard())
    setAuditVersion((v) => v + 1)
  }, [])

  const change = async (
    action: () => Promise<unknown>,
    success: string,
  ): Promise<boolean> => {
    if (pending.current) return false

    pending.current = true

    try {
      await action()
      await refresh()
      setToast(success)
      return true
    } catch (e) {
      setToast(errorMessage(e))
      return false
    } finally {
      pending.current = false
    }
  }

  useEffect(() => {
    if (!toast) return

    const t = window.setTimeout(() => setToast(null), 2600)
    return () => window.clearTimeout(t)
  }, [toast])

  const navigate = (id: string, target: string) => {
    setActive(id)
    setMobileNav(false)

    if (id === 'test-cases' || id === 'test-scenarios' || id === 'testrail' || id === 'ai-prototype' || id === 'jira' || id === 'browserstack' || id === 'figma-workspace') {
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }

    if (target === 'top') {
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } else {
      setTimeout(() => {
        document.getElementById(target)?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        })
      }, 50)
    }
  }

  const projects = data?.projects ?? []
  const actions = data?.adminActions ?? []

  const dashboardQuickActions = (data?.quickActions ?? []).filter(
    (action) => !['integrations', 'governance'].includes(action.id),
  )

  const runQuick = (a: QuickAction) => {
    const map: Record<string, [string, string]> = {
      users: ['users', 'users'],
      org: ['org', 'org'],
      create: ['projects', 'projects'],
    }

    const [id, target] = map[a.id] ?? ['control', 'top']

    navigate(id, target)
    setToast(a.id === 'create' ? 'Opening project setup' : `Opening ${a.title}`)
  }

  const handleCreateProject = async (
    name: string,
    unit: string,
    owner: string,
  ) => {
    const ok = await change(
      () => createProject({ name, unit, owner: owner || null }),
      'Project created successfully',
    )

    if (ok) setNewProjectOpen(false)
  }

  return (
    <div className="flex min-h-screen">
      <Sidebar
        collapsed={collapsed}
        onToggle={() => setCollapsed((c) => !c)}
        mobileOpen={mobileNav}
        onClose={() => setMobileNav(false)}
        active={active}
        onNavigate={navigate}
        badges={{
          projects:
            projects.filter((p) => p.setup === 'Ready to Activate').length ||
            undefined,
        }}
      />

      <div className="min-w-0 flex-1">
        <Topbar
          query={query}
          onQuery={setQuery}
          onMenu={() => setMobileNav(true)}
          onVoice={() => setVoiceOpen((v) => !v)}
          voiceOpen={voiceOpen}
          unread={actions.length}
        />

        <main
          id="top"
          className="mx-auto max-w-[1480px] space-y-5 px-4 py-6 sm:px-8 sm:py-8"
        >
          {error && (
            <div className="card flex flex-col items-center gap-3 p-12 text-center">
              <WifiOff className="text-danger" size={30} />
              <div className="font-display text-lg font-semibold">
                Couldn’t load the control center
              </div>
              <p className="text-sm text-muted">{error}</p>
              <button onClick={load} className="btn-primary">
                <RotateCw size={15} /> Try again
              </button>
            </div>
          )}

          {!data && !error && (
            <div className="space-y-5" aria-busy="true" aria-label="Loading">
              <Skeleton className="h-64" />
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-40" />
                ))}
              </div>
              <Skeleton className="h-40" />
              <div className="grid gap-5 xl:grid-cols-12">
                <Skeleton className="h-96 xl:col-span-8" />
                <Skeleton className="h-96 xl:col-span-4" />
              </div>
            </div>
          )}

          {data && active === 'test-cases' && (
            <div>
              <div className="mb-5">
                <div className="eyebrow">Quality Engineering</div>
                <h1 className="mt-1 font-display text-2xl font-semibold">
                  Test Cases
                </h1>
                <p className="mt-1 text-sm text-muted">
                  Test case generation and review workspace.
                </p>
              </div>

              <TestCaseAgent />
            </div>
          )}

          {data && active === 'test-scenarios' && (
            <div className="-mx-2 sm:-mx-4">
              <TestScenarioGenerator />
            </div>
          )}

          {data && active === 'jira' && <JiraBoard />}

          {data && active === 'testrail' && <TestRailPage />}

          {data && active === 'browserstack' && <BrowserStackPage />}

          {data && active === 'ai-prototype' && <AIPrototypeGenerator />}

          {data && active === 'figma-workspace' && (
            <FigmaWorkspace onOpenGenerator={() => navigate('ai-prototype', 'ai-prototype')} />
          )}

          {data && active !== 'test-cases' && active !== 'test-scenarios' && active !== 'jira' && active !== 'testrail' && active !== 'ai-prototype' && active !== 'browserstack' && active !== 'figma-workspace' && (
            <>
              <Reveal index={0}>
                <Hero
                  org={data.org.name}
                  score={data.org.healthScore}
                  onCreate={() => setNewProjectOpen(true)}
                />
              </Reveal>

              <Reveal index={1}>
                <StatCards stats={data.stats} />
              </Reveal>

              <Reveal index={2}>
                <QuickActions
                  actions={dashboardQuickActions}
                  onRun={runQuick}
                />
              </Reveal>

              <Reveal index={3} id="projects">
                <ProjectTable
                  projects={projects}
                  query={query}
                  onActivate={(id) =>
                    void change(
                      () => apiActivateProject(id),
                      'Project activated',
                    )
                  }
                  onReview={(p) =>
                    setToast(
                      p.owner
                        ? `Reviewing ${p.name}`
                        : `Choose an owner for ${p.name}`,
                    )
                  }
                />
              </Reveal>

              <div className="grid gap-5 xl:grid-cols-12">
                <Reveal index={4} className="xl:col-span-8">
                  <AdminActionCenter
                    actions={actions}
                    onResolve={(id) =>
                      void change(
                        () => resolveAdminAction(id),
                        'Marked as resolved',
                      )
                    }
                  />
                </Reveal>

                <Reveal
                  index={5}
                  id="users"
                  className="xl:col-span-4"
                >
                  <UsersAccess data={data.usersAccess} />
                </Reveal>
              </div>

              <div className="grid gap-5 xl:grid-cols-12">
                <Reveal
                  index={6}
                  id="org"
                  className="xl:col-span-7"
                >
                  <OrgStructure
                    data={data.orgStructure}
                    onManage={() =>
                      setToast('Opening organization structure')
                    }
                  />
                </Reveal>

                <Reveal
                  index={7}
                  id="activity"
                  className="xl:col-span-5"
                >
                  <ActivityFeed items={data.activity} />
                </Reveal>
              </div>

              <Reveal index={8} id="security">
                <div className="space-y-6">
                  <SecurityOverview />
                  <LoginActivity />
                  <AuditLogs refreshKey={auditVersion} />
                  <SecurityAlerts />
                </div>
              </Reveal>

              <Reveal index={9} id="settings">
                <div className="rounded-xl border border-line p-6">
                  <h2 className="text-xl font-semibold">Settings</h2>
                  <p className="mt-2 text-sm text-muted">
                    Manage your organization preferences and dashboard
                    configuration.
                  </p>
                </div>
              </Reveal>

              <footer className="pb-4 pt-2 text-center font-mono text-[11px] text-muted">
                Powered by Thought Frameworks
              </footer>
            </>
          )}
        </main>
      </div>

      <VoiceDock
        open={voiceOpen}
        onClose={() => setVoiceOpen(false)}
      />

      {newProjectOpen && (
        <CreateProjectModal
          onClose={() => setNewProjectOpen(false)}
          onCreate={handleCreateProject}
        />
      )}

      <div
        role="status"
        aria-live="polite"
        className={`pointer-events-none fixed bottom-6 left-1/2 z-[60] -translate-x-1/2 rounded-full bg-ink px-5 py-2.5 text-[13px] font-semibold text-bg shadow-lift transition duration-300 ${
          toast
            ? 'translate-y-0 opacity-100'
            : 'translate-y-4 opacity-0'
        }`}
      >
        {toast}
      </div>
    </div>
  )
}


type AuthUser = { id: string; fullName: string; email: string }

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [checkingSession, setCheckingSession] = useState(true)

  useEffect(() => {
    let active = true
    fetch('/api/auth/me', { credentials: 'include' })
      .then(async (response) => {
        if (!response.ok) return null
        const payload = await response.json()
        return payload?.user ?? null
      })
      .then((currentUser) => { if (active) setUser(currentUser) })
      .catch(() => { if (active) setUser(null) })
      .finally(() => { if (active) setCheckingSession(false) })
    return () => { active = false }
  }, [])

  const logout = async () => {
    try { await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }) }
    finally { setUser(null) }
  }

  if (checkingSession) {
    return <div className="flex min-h-screen items-center justify-center bg-bg text-ink">Checking your session…</div>
  }

  if (!user) {
    return <LoginPage onLoginSuccess={(signedInUser) => setUser(signedInUser)} />
  }

  return (
    <>
      <div className="fixed bottom-4 right-4 z-[100] flex items-center gap-3 rounded-full border border-line bg-surface/95 px-4 py-2 text-xs shadow-card backdrop-blur">
        <span className="max-w-[180px] truncate text-muted">Signed in as <strong className="text-ink">{user.fullName}</strong></span>
        <button type="button" onClick={logout} className="rounded-full bg-raised px-3 py-1.5 font-semibold text-ink hover:bg-line">Sign out</button>
      </div>
      <DashboardApp />
    </>
  )
}
