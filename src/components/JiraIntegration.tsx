


import { useEffect, useMemo, useState } from 'react'
import {
  ExternalLink,
  FolderPlus,
  RefreshCw,
  Send,
  ShieldCheck,
  Unplug,
  CheckCircle2,
  AlertCircle,
  Loader2,
} from 'lucide-react'

const API_URL = '/api/scenario'

type Scenario = {
  scenario_id: string
  scenario_title: string
  scenario_description: string
  requirement_id: string
  related_user_story_or_ac: string
  scenario_type: string
  priority: string
  preconditions: string[]
  test_data: string[]
  test_steps: Array<{
    step_number: number
    action: string
    expected_result: string
  }>
  expected_outcome: string
  dependencies_assumptions: string[]
  automation_candidate: string
  notes_open_questions: string[]
}

type GenerationResult = {
  project_product: string
  module_feature: string
  requirement_id_version: string
  scenarios: Scenario[]
}

type JiraSite = {
  id: string
  name: string
  url: string
}

type JiraProject = {
  id: string
  key: string
  name: string
  projectTypeKey?: string
}

type PushResult = {
  project: { key?: string; name?: string }
  created: number
  already_synced: number
  failed: number
  results: Array<{
    scenario_id: string
    status: string
    issue_key?: string
    issue_url?: string
    message?: string
  }>
}

export default function JiraIntegration({
  result,
}: {
  result: GenerationResult
}) {
  const [connected, setConnected] = useState(false)
  const [sites, setSites] = useState<JiraSite[]>([])
  const [selectedSite, setSelectedSite] = useState('')
  const [projects, setProjects] = useState<JiraProject[]>([])
  const [selectedProject, setSelectedProject] = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [newName, setNewName] = useState(result.project_product || '')
  const [newKey, setNewKey] = useState('')
  const [loading, setLoading] = useState(false)
  const [pushing, setPushing] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [pushResult, setPushResult] = useState<PushResult | null>(null)
  const [selectedScenarioId, setSelectedScenarioId] = useState('')

  // Shared Thought Frameworks theme tokens (same palette as the Control Center).
  const primary = 'bg-brand text-white shadow-lift hover:brightness-110'
  const input =
    'w-full rounded-xl border border-line bg-surface p-3 text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-brand/25 focus:border-brand'
  const secondaryButton =
    'inline-flex items-center justify-center gap-2 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-semibold text-ink transition-colors hover:bg-raised disabled:opacity-50'
  const primaryButton =
    `inline-flex items-center justify-center gap-2 rounded-xl ${primary} px-4 py-2.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50`

  const suggestedKey = useMemo(() => {
    const cleaned = newName
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '')
      .replace(/^[^A-Z]+/, '')
      .slice(0, 8)

    return cleaned.length >= 2 ? cleaned : 'SCEN'
  }, [newName])

  const loadStatus = async () => {
    setLoading(true)
    setError('')

    try {
      const response = await fetch(`${API_URL}/api/jira/status`)
      const data = await response.json()

      if (!response.ok) {
        throw new Error(
          data.detail || 'Could not read Jira connection status.'
        )
      }

      setConnected(data.connected)
      setSites(data.sites || [])
      setSelectedSite(data.selected_cloud_id || '')

      if (data.connected && data.selected_cloud_id) {
        await loadProjects()
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to contact the backend.'
      )
    } finally {
      setLoading(false)
    }
  }

  const loadProjects = async () => {
    try {
      const response = await fetch(`${API_URL}/api/jira/projects`)
      const data = await response.json()

      if (!response.ok) {
        throw new Error(
          typeof data.detail === 'string'
            ? data.detail
            : 'Could not load Jira projects.'
        )
      }

      setProjects(data)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not load Jira projects.'
      )
    }
  }

  useEffect(() => {
    void loadStatus()

    const params = new URLSearchParams(window.location.search)

    if (params.has('jira_error')) {
      setError(
        `Jira connection could not be completed (${params.get(
          'jira_error'
        )}). Please try again.`
      )
      window.history.replaceState({}, '', window.location.pathname)
    } else if (params.has('jira_connected')) {
      setMessage('Jira account connected successfully.')
      window.history.replaceState({}, '', window.location.pathname)
    }
  }, [])

  const connect = async () => {
    setError('')
    setMessage('')

    try {
      sessionStorage.setItem(
        'scenarioai_jira_pending_result',
        JSON.stringify(result)
      )

      const response = await fetch(`${API_URL}/api/jira/connect`)
      const data = await response.json()

      if (!response.ok) {
        throw new Error(
          data.detail || 'Could not start Jira authorization.'
        )
      }

      window.location.assign(data.authorization_url)
    } catch (err) {
      sessionStorage.removeItem('scenarioai_jira_pending_result')

      setError(
        err instanceof Error ? err.message : 'Could not connect Jira.'
      )
    }
  }

  const chooseSite = async (cloudId: string) => {
    setLoading(true)
    setError('')

    try {
      const response = await fetch(`${API_URL}/api/jira/select-site`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cloud_id: cloudId }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.detail || 'Could not select Jira site.')
      }

      setSelectedSite(cloudId)
      setSelectedProject('')

      await loadProjects()
      setMessage('Jira site selected.')
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not select Jira site.'
      )
    } finally {
      setLoading(false)
    }
  }

  const createProject = async () => {
    setLoading(true)
    setError('')

    try {
      const response = await fetch(`${API_URL}/api/jira/projects`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName.trim(),
          key: (newKey || suggestedKey).toUpperCase(),
          description: `Test management project created from ScenarioAI for ${result.project_product}.`,
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(
          typeof data.detail === 'string'
            ? data.detail
            : JSON.stringify(data.detail || 'Could not create Jira project.')
        )
      }

      await loadProjects()
      setSelectedProject(String(data.id))
      setShowCreate(false)
      setMessage(`Jira project ${data.key} created successfully.`)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not create Jira project.'
      )
    } finally {
      setLoading(false)
    }
  }

  const pushScenarios = async () => {
    if (!selectedProject) return

    setPushing(true)
    setError('')
    setMessage('')
    setPushResult(null)

    try {
      const response = await fetch(
        `${API_URL}/api/jira/push-scenarios`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            project_id: selectedProject,
            project_product: result.project_product,
            module_feature: result.module_feature,
            requirement_id_version: result.requirement_id_version,
            scenarios: result.scenarios,
          }),
        }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(
          typeof data.detail === 'string'
            ? data.detail
            : JSON.stringify(data.detail || 'Could not push scenarios to Jira.')
        )
      }

      setPushResult(data)
      const firstAvailableIssue = (data.results || []).find(
        (item: PushResult['results'][number]) =>
          item.status === 'created' || item.status === 'already_synced'
      )
      setSelectedScenarioId(firstAvailableIssue?.scenario_id || '')

      setMessage(
        `Jira sync finished: ${data.created} created, ${data.already_synced} already synced, ${data.failed} failed.`
      )
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not push scenarios to Jira.'
      )
    } finally {
      setPushing(false)
    }
  }

  const disconnect = async () => {
    if (
      !window.confirm(
        'Disconnect Jira from ScenarioAI? Existing Jira issues will not be deleted.'
      )
    ) {
      return
    }

    setLoading(true)

    try {
      await fetch(`${API_URL}/api/jira/disconnect`, {
        method: 'DELETE',
      })

      setConnected(false)
      setSites([])
      setProjects([])
      setSelectedSite('')
      setSelectedProject('')
      setPushResult(null)

      setMessage(
        'Jira disconnected. Existing Jira issues remain untouched.'
      )
    } catch {
      setError('Could not disconnect Jira.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="space-y-5 rounded-3xl border border-line bg-surface p-5 text-ink shadow-card">

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold text-brand">
            <ShieldCheck size={18} />
            Jira Integration
          </div>

          <h3 className="mt-2 text-lg font-semibold text-ink">
            Send reviewed scenarios to Jira
          </h3>

          <p className="mt-1 text-sm text-muted">
            Choose an existing Jira project or create one for{' '}
            {result.project_product || 'this requirement'}.
          </p>
        </div>

        <button
          onClick={() => void loadStatus()}
          disabled={loading}
          className={secondaryButton}
        >
          <RefreshCw
            size={15}
            className={loading ? 'animate-spin' : ''}
          />
          Refresh
        </button>
      </div>

      {/* Connection */}
      {!connected ? (
        <button onClick={connect} className={primaryButton}>
          <ExternalLink size={16} />
          Connect Jira Cloud
        </button>
      ) : (
        <div className="space-y-5">

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ok/20 bg-ok/10 p-4">
            <div className="flex items-center gap-2 text-sm font-medium text-ink">
              <CheckCircle2 size={18} className="text-brand" />
              Jira account connected
            </div>

            <button
              onClick={disconnect}
              disabled={loading}
              className="inline-flex items-center gap-2 text-sm font-medium text-danger hover:text-danger disabled:opacity-50"
            >
              <Unplug size={15} />
              Disconnect
            </button>
          </div>

          {/* Jira site selector */}
          {sites.length > 1 && (
            <label className="block space-y-2 text-sm font-medium text-brand">
              <span>Jira site</span>

              <select
                value={selectedSite}
                onChange={e => void chooseSite(e.target.value)}
                className={input}
              >
                <option value="">Select a Jira site</option>

                {sites.map(site => (
                  <option key={site.id} value={site.id}>
                    {site.name} — {site.url}
                  </option>
                ))}
              </select>
            </label>
          )}

          {selectedSite && (
            <>
              {/* Project selector */}
              <label className="block space-y-2 text-sm font-medium text-brand">
                <span>Select existing Jira project</span>

                <select
                  value={selectedProject}
                  onChange={e => setSelectedProject(e.target.value)}
                  className={input}
                >
                  <option value="">Choose a project</option>

                  {projects.map(project => (
                    <option key={project.id} value={project.id}>
                      {project.name} ({project.key})
                    </option>
                  ))}
                </select>
              </label>

              {/* Action buttons */}
              <div className="flex flex-wrap gap-3">
                <button
                  onClick={() => {
                    setShowCreate(v => !v)
                    setNewName(result.project_product || '')
                  }}
                  className={secondaryButton}
                >
                  <FolderPlus size={16} />
                  {showCreate
                    ? 'Cancel new project'
                    : 'Create new Jira project'}
                </button>

                <button
                  onClick={pushScenarios}
                  disabled={!selectedProject || pushing || loading}
                  className={primaryButton}
                >
                  {pushing ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <Send size={16} />
                  )}

                  {pushing
                    ? 'Pushing...'
                    : `Push ${result.scenarios.length} scenarios to Jira`}
                </button>
              </div>

              {/* Create project form */}
              {showCreate && (
                <div className="grid gap-4 rounded-2xl border border-line bg-raised p-4 sm:grid-cols-2">

                  <label className="space-y-2 text-sm font-medium text-brand">
                    <span>Project name</span>

                    <input
                      value={newName}
                      onChange={e => setNewName(e.target.value)}
                      className={input}
                      placeholder="Enter project name"
                    />
                  </label>

                  <label className="space-y-2 text-sm font-medium text-brand">
                    <span>Project key</span>

                    <input
                      value={newKey || suggestedKey}
                      onChange={e =>
                        setNewKey(
                          e.target.value
                            .toUpperCase()
                            .replace(/[^A-Z0-9]/g, '')
                            .slice(0, 10)
                        )
                      }
                      className={input}
                      placeholder="Enter project key"
                    />
                  </label>

                  <p className="sm:col-span-2 text-xs text-muted">
                    Creates a Jira Software project. Your Jira account
                    needs the global Administer Jira permission.
                  </p>

                  <button
                    onClick={createProject}
                    disabled={
                      loading ||
                      newName.trim().length < 2 ||
                      (newKey || suggestedKey).length < 2
                    }
                    className={`${primaryButton} sm:col-span-2`}
                  >
                    {loading ? 'Creating...' : 'Create Jira project'}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Success message */}
      {message && (
        <div className="rounded-lg border border-[#BFD3BA] bg-[#DFEBDD] p-3 text-sm font-medium text-ink">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={17} />
            {message}
          </div>
        </div>
      )}

      {/* Error message */}
      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-[#E3B8B1] bg-[#F4E1DC] p-3 text-sm text-danger">
          <AlertCircle size={17} className="mt-0.5 shrink-0" />
          {error}
        </div>
      )}

      {/* Jira issue results and in-dashboard issue details */}
      {pushResult && (
        <div className="space-y-4 rounded-2xl border border-line bg-raised p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 font-semibold text-ink">
                <CheckCircle2 size={18} className="text-brand" />
                Pushed Jira issues
              </div>
              <p className="mt-1 text-xs text-muted">
                Select an issue to view its scenario details here in Thought Frameworks.
              </p>
            </div>
            {pushResult.project?.key && (
              <span className="rounded-full border border-line bg-surface px-3 py-1 text-xs font-semibold text-ink">
                {pushResult.project.key}
              </span>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-ok/10 p-3 text-center">
              <p className="text-xl font-bold text-brand">{pushResult.created}</p>
              <p className="text-xs text-muted">Created</p>
            </div>
            <div className="rounded-xl bg-surface p-3 text-center">
              <p className="text-xl font-bold text-muted">{pushResult.already_synced}</p>
              <p className="text-xs text-muted">Already synced</p>
            </div>
            <div className="rounded-xl bg-danger/10 p-3 text-center">
              <p className="text-xl font-bold text-danger">{pushResult.failed}</p>
              <p className="text-xs text-muted">Failed</p>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.4fr)]">
            <div className="space-y-2">
              <h4 className="text-sm font-semibold text-ink">Issues from this push</h4>
              {pushResult.results.map((item, index) => {
                const scenario = result.scenarios.find(
                  candidate => candidate.scenario_id === item.scenario_id
                )
                const available = item.status === 'created' || item.status === 'already_synced'
                const active = selectedScenarioId === item.scenario_id

                return (
                  <button
                    key={`${item.scenario_id}-${index}`}
                    type="button"
                    disabled={!available}
                    onClick={() => setSelectedScenarioId(item.scenario_id)}
                    className={`w-full rounded-xl border p-3 text-left transition-colors ${
                      active
                        ? 'border-brand bg-brand/10 shadow-sm'
                        : 'border-line bg-surface hover:border-brand/50'
                    } disabled:cursor-not-allowed disabled:opacity-60`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="min-w-0 text-sm font-semibold text-ink">
                        {item.issue_key || item.scenario_id || 'Unknown scenario'}
                      </span>
                      <span className={`shrink-0 text-[11px] font-semibold ${
                        item.status === 'failed' ? 'text-danger' : 'text-brand'
                      }`}>
                        {item.status === 'created'
                          ? 'Created'
                          : item.status === 'already_synced'
                            ? 'Already synced'
                            : 'Failed'}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-muted">
                      {scenario?.scenario_title || item.scenario_id}
                    </p>
                    {item.status === 'failed' && item.message && (
                      <p className="mt-1 text-xs text-danger">{item.message}</p>
                    )}
                  </button>
                )
              })}
            </div>

            <div className="min-w-0 rounded-xl border border-line bg-surface p-4">
              {(() => {
                const selected = pushResult.results.find(
                  item => item.scenario_id === selectedScenarioId &&
                    (item.status === 'created' || item.status === 'already_synced')
                )
                const scenario = result.scenarios.find(
                  item => item.scenario_id === selectedScenarioId
                )

                if (!selected || !scenario) {
                  return (
                    <div className="flex min-h-40 items-center justify-center text-center text-sm text-muted">
                      Select a successfully pushed issue to see its details.
                    </div>
                  )
                }

                return (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold uppercase tracking-wide text-brand">
                          {selected.issue_key || scenario.scenario_id}
                        </p>
                        <h4 className="mt-1 text-lg font-semibold text-ink">
                          {scenario.scenario_title}
                        </h4>
                        <p className="mt-1 text-xs text-muted">
                          {pushResult.project?.name || 'Jira project'} · {scenario.scenario_id}
                        </p>
                      </div>
                      <span className="rounded-full bg-ok/10 px-3 py-1 text-xs font-semibold text-brand">
                        {selected.status === 'created' ? 'Pushed' : 'Already synced'}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <h5 className="text-sm font-semibold text-ink">Description</h5>
                      <p className="whitespace-pre-wrap text-sm leading-6 text-muted">
                        {scenario.scenario_description || 'No description provided.'}
                      </p>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <h5 className="text-sm font-semibold text-ink">Scenario type</h5>
                        <p className="mt-1 text-sm text-muted">{scenario.scenario_type || '—'}</p>
                      </div>
                      <div>
                        <h5 className="text-sm font-semibold text-ink">Priority</h5>
                        <p className="mt-1 text-sm text-muted">{scenario.priority || '—'}</p>
                      </div>
                    </div>

                    {!!scenario.preconditions?.length && (
                      <div>
                        <h5 className="text-sm font-semibold text-ink">Preconditions</h5>
                        <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-muted">
                          {scenario.preconditions.map((value, index) => <li key={index}>{value}</li>)}
                        </ul>
                      </div>
                    )}

                    {!!scenario.test_data?.length && (
                      <div>
                        <h5 className="text-sm font-semibold text-ink">Test data</h5>
                        <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-muted">
                          {scenario.test_data.map((value, index) => <li key={index}>{value}</li>)}
                        </ul>
                      </div>
                    )}

                    <div>
                      <h5 className="text-sm font-semibold text-ink">Test steps</h5>
                      {scenario.test_steps?.length ? (
                        <ol className="mt-2 space-y-2">
                          {scenario.test_steps.map((step, index) => (
                            <li key={`${step.step_number}-${index}`} className="rounded-lg bg-raised p-3">
                              <p className="text-sm font-medium text-ink">
                                {step.step_number}. {step.action}
                              </p>
                              <p className="mt-1 text-xs text-muted">
                                Expected: {step.expected_result}
                              </p>
                            </li>
                          ))}
                        </ol>
                      ) : (
                        <p className="mt-1 text-sm text-muted">No test steps provided.</p>
                      )}
                    </div>

                    <div>
                      <h5 className="text-sm font-semibold text-ink">Expected outcome</h5>
                      <p className="mt-1 whitespace-pre-wrap text-sm text-muted">
                        {scenario.expected_outcome || '—'}
                      </p>
                    </div>

                    {selected.issue_url && (
                      <a
                        href={selected.issue_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-2 rounded-xl border border-line px-4 py-2 text-sm font-semibold text-brand transition-colors hover:bg-raised"
                      >
                        Open in Jira <ExternalLink size={14} />
                      </a>
                    )}
                  </div>
                )
              })()}
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
