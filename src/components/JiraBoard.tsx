import { useCallback, useEffect, useState } from 'react'
import { RefreshCw, ExternalLink, AlertCircle, Loader2, KanbanSquare } from 'lucide-react'

const API_URL = '/api/scenario'
type JiraProject = { id: string; key: string; name: string }
type JiraIssue = {
  id: string; key: string; summary: string; status: string
  issue_type?: string; priority?: string; assignee?: string | null
  url?: string
}
type BoardData = { project: JiraProject; issues: JiraIssue[]; total: number; site_url?: string }

const columns = [
  { title: 'To Do', match: (s: string) => /to do|open|backlog|selected for development|new/i.test(s) },
  { title: 'In Progress', match: (s: string) => /progress|review|testing|development/i.test(s) },
  { title: 'Done', match: (s: string) => /done|closed|resolved|complete/i.test(s) },
]

export default function JiraBoard() {
  const [projects, setProjects] = useState<JiraProject[]>([])
  const [projectId, setProjectId] = useState('')
  const [board, setBoard] = useState<BoardData | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const loadProjects = useCallback(async () => {
    const response = await fetch(`${API_URL}/api/jira/projects`)
    const data = await response.json()
    if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'Could not load Jira projects.')
    setProjects(data)
    if (!projectId && data.length) setProjectId(String(data[0].id))
  }, [projectId])

  const loadBoard = useCallback(async () => {
    if (!projectId) return
    setLoading(true); setError('')
    try {
      const response = await fetch(`${API_URL}/api/jira/board?project_id=${encodeURIComponent(projectId)}`)
      const data = await response.json()
      if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'Could not load Jira board.')
      setBoard(data)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load Jira board.')
    } finally { setLoading(false) }
  }, [projectId])

  useEffect(() => {
    loadProjects().catch(e => setError(e instanceof Error ? e.message : 'Could not load Jira projects.'))
  }, [loadProjects])
  useEffect(() => { if (projectId) void loadBoard() }, [projectId, loadBoard])

  if (error && !board && !projects.length) return (
    <section className="card space-y-3 p-6">
      <div className="flex items-center gap-2 font-semibold"><AlertCircle size={18} className="text-danger"/> Jira board unavailable</div>
      <p className="text-sm text-muted">{error}</p>
      <button className="btn-primary" onClick={() => { setError(''); loadProjects().catch(e => setError(String(e))) }}>Try again</button>
    </section>
  )

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="eyebrow flex items-center gap-2"><KanbanSquare size={15}/> Jira Workspace</div>
          <h1 className="mt-1 font-display text-2xl font-semibold">Jira Board</h1>
          <p className="mt-1 text-sm text-muted">Issues from your connected Jira project, grouped by workflow status.</p>
        </div>
        <div className="flex items-center gap-2">
          <select className="rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink" value={projectId} onChange={e => setProjectId(e.target.value)}>
            {projects.map(p => <option key={p.id} value={p.id}>{p.name} ({p.key})</option>)}
          </select>
          <button className="btn-secondary" onClick={() => void loadBoard()} disabled={loading || !projectId}>
            {loading ? <Loader2 size={15} className="animate-spin"/> : <RefreshCw size={15}/>} Refresh
          </button>
        </div>
      </div>
      {error && <div className="rounded-xl border border-danger/20 bg-danger/5 p-3 text-sm text-danger">{error}</div>}
      {!projects.length && !loading && <div className="card p-6 text-sm text-muted">No Jira projects found. Connect Jira from the Test Scenarios page first.</div>}
      {loading && !board && <div className="card flex items-center gap-2 p-8 text-sm text-muted"><Loader2 className="animate-spin" size={18}/> Loading Jira issues…</div>}
      {board && <>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><h2 className="font-semibold">{board.project.name} <span className="text-muted">({board.project.key})</span></h2><p className="text-xs text-muted">{board.total} issues loaded</p></div>
          {board.site_url && <a className="inline-flex items-center gap-2 text-sm font-semibold text-brand hover:underline" href={`${board.site_url}/jira/software/projects/${board.project.key}/boards`} target="_blank" rel="noreferrer">Open in Jira <ExternalLink size={14}/></a>}
        </div>
        <div className="grid gap-4 xl:grid-cols-3">
          {columns.map(col => {
            const items = board.issues.filter(issue => col.match(issue.status))
            return <div key={col.title} className="min-h-64 rounded-2xl border border-line bg-raised/60 p-3">
              <div className="mb-3 flex items-center justify-between"><h3 className="text-sm font-semibold">{col.title}</h3><span className="rounded-full bg-surface px-2 py-0.5 text-xs text-muted">{items.length}</span></div>
              <div className="space-y-2">
                {items.map(issue => <article key={issue.id} className="rounded-xl border border-line bg-surface p-3 shadow-sm">
                  <div className="flex items-center justify-between gap-2"><span className="font-mono text-[11px] font-semibold text-brand">{issue.key}</span><span className="text-[10px] text-muted">{issue.priority || issue.issue_type || ''}</span></div>
                  <p className="mt-2 text-sm font-medium text-ink">{issue.summary}</p>
                  <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-muted"><span>{issue.assignee || 'Unassigned'}</span><span>{issue.status}</span></div>
                  {issue.url && <a href={issue.url} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline">View issue <ExternalLink size={11}/></a>}
                </article>)}
                {!items.length && <div className="rounded-xl border border-dashed border-line p-5 text-center text-xs text-muted">No issues in this column</div>}
              </div>
            </div>
          })}
        </div>
        <p className="text-xs text-muted">The board is rendered inside Thought Frameworks using live Jira issue data. Workflow statuses outside these standard groups may need column mapping.</p>
      </>}
    </section>
  )
}
