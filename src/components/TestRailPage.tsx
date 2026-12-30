
import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, ExternalLink, RefreshCw, Send, ShieldCheck } from 'lucide-react'

type TestCase = {
  test_case_id?: string; requirement_name?: string; title?: string; priority?: string; execution_steps?: unknown[];
  preconditions?: unknown; expected_result?: string; requirement_id?: string;
  user_story_id?: string; scenario_id?: string; acceptance_criteria_id?: string | string[];
  test_case_type?: string; severity?: string; test_level?: string; test_environment?: string;
  test_data?: unknown; ai_predicted_result?: string; execution_status?: string;
  automation_status?: string; reviewed_by?: string; review_status?: string;
}
type Project = { id: number; name: string }
type Suite = { id: number; name: string }
type Section = { id: number; name: string }
type TestRailCase = { id: number; title?: string; priority_id?: number; type_name?: string; custom_preconds?: string; custom_steps_separated?: { content?: string; expected?: string }[]; custom_steps?: string; custom_expected?: string; refs?: string }
const API = '/api/testcase'

export default function TestRailPage() {
  const [configured, setConfigured] = useState(false)
  const [message, setMessage] = useState('')
  const [result, setResult] = useState('')
  const [projects, setProjects] = useState<Project[]>([])
  const [suites, setSuites] = useState<Suite[]>([])
  const [sections, setSections] = useState<Section[]>([])
  const [cases, setCases] = useState<TestCase[]>([])
  const [remoteCases, setRemoteCases] = useState<TestRailCase[]>([])
  const [remoteCasesLoading, setRemoteCasesLoading] = useState(false)
  const [expandedRemoteCaseId, setExpandedRemoteCaseId] = useState<number | null>(null)
  const [projectId, setProjectId] = useState('')
  const [suiteId, setSuiteId] = useState('')
  const [sectionId, setSectionId] = useState('')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [sending, setSending] = useState(false)
  const [testRailUrl, setTestRailUrl] = useState('')
  const [createdCases, setCreatedCases] = useState<{ id: number; title: string }[]>([])
  const [expandedCaseId, setExpandedCaseId] = useState<string | null>(null)

  const [openGroups, setOpenGroups] = useState<string[]>([])
  const [newProjectName, setNewProjectName] = useState('')
  const [newSectionName, setNewSectionName] = useState('')
  const [creatingProject, setCreatingProject] = useState(false)

  const displayValue = (value: unknown) => {
    if (value === null || value === undefined || value === '') return 'Not available'
    if (Array.isArray(value)) return value.map(item => typeof item === 'object' ? JSON.stringify(item) : String(item)).join(', ')
    if (typeof value === 'object') return JSON.stringify(value, null, 2)
    return String(value)
  }

  const renderCaseSteps = (steps: unknown[] = []) => (
    !steps.length ? <p className="text-sm text-muted">No execution steps available.</p> :
    <div className="overflow-x-auto"><table className="w-full text-left text-sm">
      <thead><tr className="border-b border-line text-muted"><th className="p-2">Step</th><th className="p-2">Action</th><th className="p-2">Expected result</th></tr></thead>
      <tbody>{steps.map((raw, index) => {
        const step = typeof raw === 'string' ? { action: raw } : (raw || {}) as Record<string, unknown>
        return <tr key={index} className="border-b border-line"><td className="p-2">{displayValue(step.step ?? index + 1)}</td><td className="p-2 whitespace-pre-wrap">{displayValue(step.action ?? step.test_action ?? step.description)}</td><td className="p-2 whitespace-pre-wrap">{displayValue(step.expected_result)}</td></tr>
      })}</tbody>
    </table></div>
  )

  const loadHistory = useCallback(async () => {
    const response = await fetch(`${API}/test-cases`)
    const data = await response.json().catch(() => [])
    if (!response.ok) throw new Error(data.detail || 'Could not load generated test cases.')
    const rows: TestCase[] = Array.isArray(data) ? data : data.test_cases ?? []
    setCases(rows)
    // Nothing is selected automatically; a refresh keeps what you already ticked.
    const ids = new Set(rows.map((item, index) => item.test_case_id || `row-${index}`))
    setSelectedIds(old => old.filter(id => ids.has(id)))
  }, [])

  const loadRemoteCases = async (pid: string, secId: string, suite: string) => {
    if (!pid || !secId) { setRemoteCases([]); return }
    setRemoteCasesLoading(true)
    try {
      const suffix = suite ? `?suite_id=${suite}` : ''
      const response = await fetch(`${API}/testrail/projects/${pid}/sections/${secId}/cases${suffix}`)
      const data = await response.json().catch(() => [])
      if (!response.ok) throw new Error(data.detail || 'Could not load TestRail cases.')
      setRemoteCases(Array.isArray(data) ? data : data.cases ?? [])
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not load TestRail cases.')
      setRemoteCases([])
    } finally { setRemoteCasesLoading(false) }
  }

  const loadSections = async (pid: string, sid: string) => {
    const suffix = sid ? `?suite_id=${sid}` : ''
    const response = await fetch(`${API}/testrail/projects/${pid}/sections${suffix}`)
    const data = await response.json().catch(() => [])
    if (!response.ok) throw new Error(data.detail || 'Could not load TestRail sections.')
    const rows: Section[] = Array.isArray(data) ? data : []
    setSections(rows)
    const firstSection = rows[0] ? String(rows[0].id) : ''
    setSectionId(firstSection)
    await loadRemoteCases(pid, firstSection, sid)
  }

  const connect = async () => {
    setLoading(true); setMessage(''); setResult('')
    try {
      const statusResponse = await fetch(`${API}/testrail/status`)
      const status = await statusResponse.json()
      if (!statusResponse.ok || !status.configured) throw new Error(status.message || 'TestRail is not configured.')
      setTestRailUrl(status.base_url || '')
      const response = await fetch(`${API}/testrail/projects`)
      const data = await response.json().catch(() => [])
      if (!response.ok) throw new Error(data.detail || 'Could not load TestRail projects.')
      const rows: Project[] = Array.isArray(data) ? data : []
      setConfigured(true); setProjects(rows)
      if (!rows.length) { setMessage('Your TestRail account has no accessible projects.'); return }
      const preferred = String(status.default_project_id || '')
      const chosen = rows.some(p => String(p.id) === preferred) ? preferred : String(rows[0].id)
      setProjectId(chosen)
      const suiteResponse = await fetch(`${API}/testrail/projects/${chosen}/suites`)
      const suiteData = await suiteResponse.json().catch(() => [])
      if (!suiteResponse.ok) throw new Error(suiteData.detail || 'Could not load TestRail suites.')
      const suiteRows: Suite[] = Array.isArray(suiteData) ? suiteData : []
      setSuites(suiteRows)
      const firstSuite = suiteRows[0] ? String(suiteRows[0].id) : ''
      setSuiteId(firstSuite)
      await loadSections(chosen, firstSuite)
      setMessage('Connected to TestRail. Choose a destination and select the generated cases to export.')
    } catch (error) { setConfigured(false); setMessage(error instanceof Error ? error.message : 'Could not connect to TestRail.') }
    finally { setLoading(false) }
  }

  useEffect(() => {
    loadHistory().catch(error => setMessage(error.message))
    fetch(`${API}/testrail/status`).then(response => response.json()).then(status => {
      if (status.base_url) setTestRailUrl(status.base_url)
    }).catch(() => undefined)
  }, [loadHistory])

  const changeProject = async (value: string) => {
    setProjectId(value); setSuiteId(''); setSectionId(''); setLoading(true)
    try {
      const response = await fetch(`${API}/testrail/projects/${value}/suites`)
      const data = await response.json().catch(() => [])
      if (!response.ok) throw new Error(data.detail || 'Could not load suites.')
      const rows: Suite[] = Array.isArray(data) ? data : []
      setSuites(rows)
      const first = rows[0] ? String(rows[0].id) : ''
      setSuiteId(first); await loadSections(value, first)
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not load project.') }
    finally { setLoading(false) }
  }

  const createProject = async () => {
    const name = newProjectName.trim()
    if (!name) { setMessage('Enter a name for the new project.'); return }
    setCreatingProject(true); setMessage(''); setResult(''); setCreatedCases([])
    try {
      const response = await fetch(`${API}/testrail/projects`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, section_name: newSectionName.trim() || 'Test Cases' }) })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'Could not create the project.')
      setProjects(old => [...old, { id: data.id, name: data.name }])
      setNewProjectName(''); setNewSectionName('')
      await changeProject(String(data.id))
      setMessage(data.section_error ? `Project "${data.name}" was created, but its section was not: ${data.section_error}` : `Project "${data.name}" created and selected.`)
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not create the project.') }
    finally { setCreatingProject(false) }
  }

  const changeSuite = async (value: string) => {
    setSuiteId(value); setLoading(true)
    try { await loadSections(projectId, value) }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Could not load sections.') }
    finally { setLoading(false) }
  }

  const sendCases = async () => {
    const selected = cases.filter((item, index) => selectedIds.includes(item.test_case_id || `row-${index}`))
    if (!selected.length || !projectId || !sectionId) { setMessage('Select at least one test case and a destination section.'); return }
    setSending(true); setMessage(''); setResult(''); setCreatedCases([])
    try {
      const response = await fetch(`${API}/testrail/push`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project_id: Number(projectId), suite_id: suiteId ? Number(suiteId) : null, section_id: Number(sectionId), test_cases: selected }) })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.detail || 'TestRail export failed.')
      setResult(`${data.created_count || 0} case(s) created, ${data.skipped_count || 0} skipped, ${data.failed_count || 0} failed.`)
      setCreatedCases((data.created || []).filter((item: { testrail_case_id?: number }) => item.testrail_case_id).map((item: { testrail_case_id: number; title?: string }) => ({ id: item.testrail_case_id, title: item.title || `Case ${item.testrail_case_id}` })))
      if (data.errors?.length) setMessage(data.errors.map((item: { title?: string; error: string }) => `${item.title || 'Test case'}: ${item.error}`).join(' | '))
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not send test cases.') }
    finally { setSending(false) }
  }

  // Saved test cases grouped under their requirement name.
  const groups = new Map<string, { item: TestCase; index: number; id: string }[]>()
  cases.forEach((item, index) => {
    const name = item.requirement_name || 'Older test cases (no requirement name)'
    if (!groups.has(name)) groups.set(name, [])
    groups.get(name)!.push({ item, index, id: item.test_case_id || `row-${index}` })
  })

  return <div className="space-y-6">
    <section className="card p-6 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><div className="eyebrow">QUALITY ENGINEERING / INTEGRATIONS</div><h1 className="mt-2 font-display text-3xl font-semibold text-ink">TestRail Workspace</h1><p className="mt-2 max-w-2xl text-sm text-muted">Connect your TestRail account, choose a project and destination section, then publish generated test cases without leaving Thought Frameworks.</p></div>
        <div className="flex flex-wrap gap-2">
          {testRailUrl && <a className="btn-ghost inline-flex items-center gap-2" href={testRailUrl} target="_blank" rel="noreferrer"><ExternalLink size={16}/>Open TestRail</a>}
          <button className="btn-primary" onClick={connect} disabled={loading}><RefreshCw size={16}/>{loading ? 'Connecting…' : configured ? 'Refresh connection' : 'Connect TestRail'}</button>
        </div>
      </div>
      <div className="mt-6 flex items-center gap-3 rounded-xl border border-line bg-raised p-4"><ShieldCheck size={20} className={configured ? 'text-success' : 'text-muted'}/><div><div className="text-sm font-semibold text-ink">{configured ? 'TestRail connected' : 'Connection not established'}</div><div className="text-xs text-muted">{configured ? 'Your projects and sections are available below.' : 'Connection settings are securely read by the backend from its environment configuration.'}</div></div></div>
      {message && <div className="mt-4 rounded-xl border border-line bg-raised p-3 text-sm text-ink">{message}</div>}
      {result && <div className="mt-4 flex items-center gap-2 rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-800"><CheckCircle2 size={17}/>{result}</div>}
      {createdCases.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{createdCases.map(item => <a key={item.id} className="btn-ghost inline-flex items-center gap-2" href={`${testRailUrl}/index.php?/cases/view/${item.id}`} target="_blank" rel="noreferrer">Open {item.title} in TestRail <ExternalLink size={14}/></a>)}</div>}
      {configured && <div className="mt-6 grid gap-4 md:grid-cols-3">
        <label className="form-group"><span className="text-sm font-semibold text-ink">Project</span><select className="mt-2 w-full rounded-lg border border-line bg-surface p-3 text-sm" value={projectId} onChange={e => changeProject(e.target.value)}>{projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label className="form-group"><span className="text-sm font-semibold text-ink">Test Suite</span><select className="mt-2 w-full rounded-lg border border-line bg-surface p-3 text-sm" value={suiteId} onChange={e => changeSuite(e.target.value)}><option value="">No suite selected</option>{suites.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <label className="form-group"><span className="text-sm font-semibold text-ink">Section</span><select className="mt-2 w-full rounded-lg border border-line bg-surface p-3 text-sm" value={sectionId} onChange={e => { setSectionId(e.target.value); loadRemoteCases(projectId, e.target.value, suiteId) }}>{sections.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      </div>}
      {configured && <div className="mt-6 border-t border-line pt-6">
        <h2 className="font-display text-lg font-semibold text-ink">Create a new project</h2>
        <div className="mt-3 grid gap-3 md:grid-cols-[1fr_1fr_auto]">
          <input aria-label="New project name" className="w-full rounded-lg border border-line bg-surface p-3 text-sm" placeholder="Project name, e.g. Food Delivery App" maxLength={250} value={newProjectName} onChange={e => setNewProjectName(e.target.value)}/>
          <input aria-label="First section name" className="w-full rounded-lg border border-line bg-surface p-3 text-sm" placeholder="Section name, e.g. Login Page (optional)" maxLength={250} value={newSectionName} onChange={e => setNewSectionName(e.target.value)}/>
          <button type="button" className="btn-primary" onClick={createProject} disabled={creatingProject || loading || !newProjectName.trim()}>{creatingProject ? 'Creating…' : 'Create project'}</button>
        </div>
      </div>}
      {configured && sectionId && <div className="mt-6 border-t border-line pt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><div className="eyebrow">TESTRAIL SECTION CONTENT</div><h2 className="mt-1 font-display text-xl font-semibold text-ink">Saved TestRail test cases</h2><p className="mt-1 text-sm text-muted">Select a section above to browse its saved cases and open their full descriptions.</p></div>
          <button className="btn-ghost" onClick={() => loadRemoteCases(projectId, sectionId, suiteId)} disabled={remoteCasesLoading}><RefreshCw size={15}/>{remoteCasesLoading ? 'Loading…' : 'Refresh cases'}</button>
        </div>
        {remoteCasesLoading ? <p className="mt-4 text-sm text-muted">Loading cases from TestRail…</p> : remoteCases.length === 0 ? <p className="mt-4 rounded-xl bg-raised p-4 text-sm text-muted">No TestRail cases were found in this section.</p> :
          <div className="mt-4 divide-y divide-line rounded-xl border border-line">{remoteCases.map(item => {
            const expanded = expandedRemoteCaseId === item.id
            return <div key={item.id} className="p-4">
              <button type="button" className="flex w-full items-start justify-between gap-3 text-left" onClick={() => setExpandedRemoteCaseId(expanded ? null : item.id)} aria-expanded={expanded}>
                <span><span className="block text-xs font-semibold text-brand">C{item.id} · {item.type_name || 'Test case'}</span><span className="mt-1 block text-sm font-semibold text-ink">{item.title || 'Untitled test case'}</span></span>
                <span className="text-sm text-muted">{expanded ? '−' : '+'}</span>
              </button>
              {expanded && <div className="mt-4 space-y-4 rounded-lg border border-line bg-surface p-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div><div className="text-xs font-semibold text-muted">Preconditions / Description</div><p className="mt-1 whitespace-pre-wrap text-sm text-ink">{item.custom_preconds || 'Not available'}</p></div>
                  <div><div className="text-xs font-semibold text-muted">Expected result</div><p className="mt-1 whitespace-pre-wrap text-sm text-ink">{item.custom_expected || 'Not available'}</p></div>
                  <div><div className="text-xs font-semibold text-muted">References</div><p className="mt-1 text-sm text-ink">{item.refs || 'Not available'}</p></div>
                </div>
                <div><h3 className="mb-2 text-sm font-semibold text-ink">Execution steps</h3>
                  {item.custom_steps_separated?.length ? <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-line text-muted"><th className="p-2">Step</th><th className="p-2">Action</th><th className="p-2">Expected result</th></tr></thead><tbody>{item.custom_steps_separated.map((step, index) => <tr key={index} className="border-b border-line"><td className="p-2">{index + 1}</td><td className="p-2 whitespace-pre-wrap">{step.content || 'Not available'}</td><td className="p-2 whitespace-pre-wrap">{step.expected || 'Not available'}</td></tr>)}</tbody></table></div> : <p className="whitespace-pre-wrap text-sm text-muted">{item.custom_steps || 'No execution steps available.'}</p>}
                </div>
              </div>}
            </div>
          })}</div>}
      </div>}
    </section>
    <section className="card p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><div className="eyebrow">SAVED OUTPUT</div><h2 className="mt-1 font-display text-xl font-semibold text-ink">Generated test cases</h2><p className="mt-1 text-sm text-muted">Select the saved cases you want to publish to TestRail.</p></div><button className="btn-ghost" onClick={() => loadHistory().catch((e: unknown) => setMessage(e instanceof Error ? e.message : 'Could not refresh test cases.'))}><RefreshCw size={15}/>Refresh list</button></div>
      {!cases.length ? <p className="mt-6 rounded-xl bg-raised p-5 text-sm text-muted">No saved test cases yet. Generate test cases in the Test Cases workspace first.</p> : <>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3"><span className="text-sm text-muted">{selectedIds.length} of {cases.length} selected</span><div className="flex gap-2"><button className="btn-ghost" onClick={() => setSelectedIds(cases.map((c,i) => c.test_case_id || `row-${i}`))}>Select all</button><button className="btn-ghost" onClick={() => setSelectedIds([])}>Clear selection</button></div></div>
        <div className="mt-4 space-y-3">{Array.from(groups, ([name, rows]) => {
          const ids = rows.map(row => row.id)
          const count = ids.filter(id => selectedIds.includes(id)).length
          const open = openGroups.includes(name)
          return <div key={name} className="rounded-xl border border-line">
          <div className="flex items-center gap-3 bg-raised p-4">
            <input aria-label={`Select all test cases for ${name}`} type="checkbox" checked={count === ids.length}
              ref={box => { if (box) box.indeterminate = count > 0 && count < ids.length }}
              onChange={e => { const checked = e.target.checked; setSelectedIds(old => { const rest = old.filter(x => !ids.includes(x)); return checked ? [...rest, ...ids] : rest }) }}/>
            <button type="button" className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left" onClick={() => setOpenGroups(old => open ? old.filter(x => x !== name) : [...old, name])} aria-expanded={open}>
              <span><span className="block text-sm font-semibold text-ink">{name}</span><span className="mt-1 block text-xs text-muted">{rows.length} test case(s) · {count} selected</span></span>
              <span className="text-sm text-muted">{open ? '−' : '+'}</span>
            </button>
          </div>
          {open && <div className="divide-y divide-line border-t border-line">{rows.map(({ item, index, id }) => { const expanded = expandedCaseId === id; return <div key={id} className="p-4 hover:bg-raised">
          <div className="flex items-start gap-3"><input aria-label={`Select ${item.test_case_id || item.title || 'test case'}`} className="mt-1" type="checkbox" checked={selectedIds.includes(id)} onChange={e => setSelectedIds(old => e.target.checked ? [...old,id] : old.filter(x => x !== id))}/>
            <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setExpandedCaseId(expanded ? null : id)} aria-expanded={expanded}>
              <span className="block text-xs font-semibold text-brand">{item.test_case_id || `Test case ${index+1}`} · {item.priority || 'Medium'} priority</span>
              <span className="mt-1 block text-sm font-semibold text-ink">{item.title || 'Untitled test case'}</span>
              <span className="mt-1 block text-xs text-muted">{expanded ? 'Hide test case details −' : 'View test case details +'}</span>
            </button>
          </div>
          {expanded && <div className="mt-4 space-y-4 rounded-lg border border-line bg-surface p-4">
            <div><h3 className="mb-2 text-sm font-semibold text-ink">Test case description</h3><dl className="grid gap-3 sm:grid-cols-2">
              {([
                ['Test case ID', item.test_case_id], ['Title', item.title],
                ['Requirement / User story', item.requirement_id || item.user_story_id], ['Scenario ID', item.scenario_id],
                ['Acceptance criteria', item.acceptance_criteria_id], ['Type', item.test_case_type],
                ['Priority', item.priority], ['Severity', item.severity], ['Test level', item.test_level],
                ['Environment', item.test_environment], ['Preconditions', item.preconditions],
                ['Test data', item.test_data], ['Expected result', item.expected_result],
                ['AI predicted result', item.ai_predicted_result], ['Execution status', item.execution_status],
                ['Automation status', item.automation_status], ['Review status', item.review_status],
                ['Reviewed by', item.reviewed_by]
              ] as [string, unknown][]).map(([label, value]) => <div key={label}><dt className="text-xs font-semibold text-muted">{label}</dt><dd className="mt-1 whitespace-pre-wrap text-sm text-ink">{displayValue(value)}</dd></div>)}
            </dl></div>
            <div><h3 className="mb-2 text-sm font-semibold text-ink">Execution steps</h3>{renderCaseSteps(item.execution_steps)}</div>
          </div>}
        </div>})}</div>}
          </div>
        })}</div>
        <button className="btn-primary mt-5" onClick={sendCases} disabled={!configured || sending || !selectedIds.length || !sectionId}><Send size={16}/>{sending ? 'Publishing…' : `Send ${selectedIds.length} selected case(s) to TestRail`}</button>
      </>}
    </section>
    <p className="flex items-center gap-2 text-xs text-muted"><ExternalLink size={14}/> TestRail data is transferred through its API. You stay in Thought Frameworks while the backend creates cases in your selected TestRail project.</p>
  </div>
}
