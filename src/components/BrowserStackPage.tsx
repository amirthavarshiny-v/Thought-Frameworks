
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Activity, ArrowRight, CheckCircle2, CircleAlert, Cloud,
  Code2, ExternalLink, Eye, EyeOff, KeyRound,
  Loader2, Monitor, RefreshCw, Smartphone, Unplug, Wifi,
} from 'lucide-react'

const API_URL = '/api/scenario/api/browserstack'
const TEST_CASE_API = '/api/testcase'

type SavedCase = {
  test_case_id?: string; requirement_name?: string; title?: string; priority?: string
  preconditions?: string[] | string; test_data?: unknown; expected_result?: string; review_status?: string
  execution_steps?: Array<string | { action?: string; test_action?: string; expected_result?: string }>
}
type RunResult = {
  id: string; title: string; status: string; message?: string; session_url?: string | null
  steps?: { action?: string; status?: string; details?: string }[]
}

// Turns a saved test case into the plain-text steps the Selenium planner reads.
function stepsText(item: SavedCase) {
  const lines: string[] = []
  const preconditions = Array.isArray(item.preconditions) ? item.preconditions.join('; ') : item.preconditions
  if (preconditions) lines.push(`Preconditions: ${preconditions}`)
  if (item.test_data && (typeof item.test_data !== 'object' || Object.keys(item.test_data).length))
    lines.push(`Test data: ${typeof item.test_data === 'string' ? item.test_data : JSON.stringify(item.test_data)}`)
  ;(item.execution_steps || []).forEach((step, index) => {
    const action = typeof step === 'string' ? step : step.action || step.test_action || ''
    const expected = typeof step === 'string' ? '' : step.expected_result || ''
    lines.push(`${index + 1}. ${action}${expected ? ` (Expected: ${expected})` : ''}`)
  })
  if (item.expected_result) lines.push(`Overall expected result: ${item.expected_result}`)
  return lines.join('\n').slice(0, 12000)
}

type BrowserOption = {
  os?: string
  os_version?: string
  browser?: string
  browser_version?: string | null
  device?: string | null
  real_mobile?: boolean | null
}
type Session = {
  name?: string
  hashed_id?: string
  status?: string
  duration?: number
  os?: string
  os_version?: string
  browser?: string
  browser_version?: string
  device?: string | null
  reason?: string
  browser_url?: string
  video_url?: string
  logs?: string
}
type Build = { automation_build?: { name?: string; hashed_id?: string; status?: string; duration?: number; public_url?: string } }
type BuildDetails = { build?: { automation_build?: { name?: string; status?: string; duration?: number }; sessions?: Array<{ automation_session?: Session }> } }

function messageFrom(data: any, fallback: string) {
  if (typeof data?.detail === 'string') return data.detail
  if (typeof data?.detail?.message === 'string') return data.detail.message
  return fallback
}

function Step({ number, title, description, active = false, complete = false }: {
  number: number; title: string; description: string; active?: boolean; complete?: boolean
}) {
  return (
    <div className="flex min-w-0 items-start gap-3">
      <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
        complete ? 'bg-emerald-600 text-white' : active ? 'bg-brand text-white' : 'border border-line bg-surface text-muted'
      }`}>
        {complete ? <CheckCircle2 size={17}/> : number}
      </div>
      <div className="min-w-0">
        <p className="text-sm font-semibold">{title}</p>
        <p className="mt-0.5 text-xs leading-5 text-muted">{description}</p>
      </div>
    </div>
  )
}

export default function BrowserStackPage() {
  const [connected, setConnected] = useState(false)
  const [username, setUsername] = useState('')
  const [accessKey, setAccessKey] = useState('')
  const [showKey, setShowKey] = useState(false)
  const [browsers, setBrowsers] = useState<BrowserOption[]>([])
  const [builds, setBuilds] = useState<Build[]>([])
  const [selectedBuild, setSelectedBuild] = useState('')
  const [details, setDetails] = useState<BuildDetails | null>(null)
  const [selectedBrowser, setSelectedBrowser] = useState('Chrome')
  const [selectedOS, setSelectedOS] = useState('Windows')
  const [selectedVersion, setSelectedVersion] = useState('latest')
  const [applicationUrl, setApplicationUrl] = useState('https://example.com')
  const [buildName, setBuildName] = useState('Thought Frameworks Regression')
  const [activeMode, setActiveMode] = useState<'manual' | 'automation'>('automation')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [savedCases, setSavedCases] = useState<SavedCase[]>([])
  const [casesLoading, setCasesLoading] = useState(false)
  const [casesError, setCasesError] = useState('')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [openGroups, setOpenGroups] = useState<string[]>([])
  const [previewId, setPreviewId] = useState<string | null>(null)
  const [executionMode, setExecutionMode] = useState<'browserstack' | 'local'>('browserstack')
  const [executing, setExecuting] = useState(false)
  const [results, setResults] = useState<RunResult[]>([])

  const loadCases = useCallback(async () => {
    setCasesLoading(true)
    setCasesError('')
    try {
      const response = await fetch(`${TEST_CASE_API}/test-cases`)
      const data = await response.json().catch(() => null)
      if (!response.ok || !data) throw new Error(messageFrom(data, 'Could not load saved test cases.'))
      const rows: SavedCase[] = Array.isArray(data) ? data : data.test_cases ?? []
      // Only cases with an ID and steps can be run.
      const usable = rows.filter(item => item.test_case_id && item.execution_steps?.length)
      setSavedCases(usable)
      setSelectedIds(old => old.filter(id => usable.some(item => item.test_case_id === id)))
    } catch (e) {
      setCasesError(e instanceof Error ? e.message : 'Could not load saved test cases.')
    } finally {
      setCasesLoading(false)
    }
  }, [])

  useEffect(() => { void loadCases() }, [loadCases])

  const groups = useMemo(() => {
    const map = new Map<string, SavedCase[]>()
    savedCases.forEach(item => {
      const name = item.requirement_name || 'Older test cases (no requirement name)'
      if (!map.has(name)) map.set(name, [])
      map.get(name)!.push(item)
    })
    return Array.from(map)
  }, [savedCases])


  const loadData = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const statusResponse = await fetch(`${API_URL}/status`)
      const statusData = await statusResponse.json()
      if (!statusResponse.ok) throw new Error(messageFrom(statusData, 'Could not read BrowserStack connection status.'))
      setConnected(Boolean(statusData.connected))
      if (statusData.connected) {
        const [browserResponse, buildResponse] = await Promise.all([
          fetch(`${API_URL}/browsers`),
          fetch(`${API_URL}/builds?limit=20`),
        ])
        const browserData = await browserResponse.json()
        const buildData = await buildResponse.json()
        if (!browserResponse.ok) throw new Error(messageFrom(browserData, 'Could not load browser options.'))
        if (!buildResponse.ok) throw new Error(messageFrom(buildData, 'Could not load BrowserStack builds.'))
        setBrowsers(Array.isArray(browserData) ? browserData : [])
        setBuilds(Array.isArray(buildData) ? buildData : [])
      } else {
        setBrowsers([])
        setBuilds([])
        setDetails(null)
        setSelectedBuild('')
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not contact BrowserStack.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void loadData() }, [loadData])

  const desktopOptions = useMemo(
    () => browsers.filter(b => !b.real_mobile && !b.device),
    [browsers],
  )
  const browserNames = useMemo(
    () => Array.from(new Set(desktopOptions.map(b => b.browser).filter(Boolean))) as string[],
    [desktopOptions],
  )
  const osNames = useMemo(
    () => Array.from(new Set(desktopOptions.filter(b => b.browser?.toLowerCase() === selectedBrowser.toLowerCase()).map(b => b.os).filter(Boolean))) as string[],
    [desktopOptions, selectedBrowser],
  )
  const versions = useMemo(
    () => Array.from(new Set(desktopOptions
      .filter(b => b.browser?.toLowerCase() === selectedBrowser.toLowerCase() && b.os === selectedOS)
      .map(b => b.browser_version).filter(Boolean))) as string[],
    [desktopOptions, selectedBrowser, selectedOS],
  )
  const mobileCount = browsers.filter(b => Boolean(b.real_mobile)).length

  useEffect(() => {
    if (browserNames.length && !browserNames.includes(selectedBrowser)) setSelectedBrowser(browserNames[0])
  }, [browserNames, selectedBrowser])
  useEffect(() => {
    if (osNames.length && !osNames.includes(selectedOS)) setSelectedOS(osNames[0])
  }, [osNames, selectedOS])
  useEffect(() => {
    if (versions.length && selectedVersion !== 'latest' && !versions.includes(selectedVersion)) setSelectedVersion('latest')
  }, [versions, selectedVersion])

  const connect = async () => {
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const response = await fetch(`${API_URL}/connect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), access_key: accessKey.trim() }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(messageFrom(data, 'BrowserStack connection failed.'))
      setUsername('')
      setAccessKey('')
      setNotice('BrowserStack account connected successfully.')
      await loadData()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not connect BrowserStack.')
    } finally {
      setSaving(false)
    }
  }

  const disconnect = async () => {
    if (!window.confirm('Disconnect BrowserStack and remove the saved credentials?')) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const response = await fetch(`${API_URL}/disconnect`, { method: 'DELETE' })
      const data = await response.json()
      if (!response.ok) throw new Error(messageFrom(data, 'Could not disconnect BrowserStack.'))
      setNotice('BrowserStack disconnected.')
      await loadData()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not disconnect BrowserStack.')
    } finally {
      setSaving(false)
    }
  }


  // Runs the selected test cases one after another, one browser session each.
  const runAutomatedTest = async () => {
    const selected = savedCases.filter(item => selectedIds.includes(item.test_case_id!))
    setExecuting(true); setError(''); setNotice(''); setResults([])
    let passed = 0
    for (const [index, item] of selected.entries()) {
      const id = item.test_case_id!
      const title = item.title || id
      setNotice(`Running ${index + 1} of ${selected.length}: ${title}`)
      let result: RunResult
      try {
        const response = await fetch(`${API_URL}/execute`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            application_url: applicationUrl.trim(), execution_mode: executionMode,
            browser: selectedBrowser, os: selectedOS, browser_version: selectedVersion,
            build_name: buildName.trim(), session_name: `${id} ${title}`.slice(0, 100),
            test_case_title: title.slice(0, 200), test_steps: stepsText(item),
          }),
        })
        const data = await response.json()
        if (!response.ok) throw new Error(messageFrom(data, 'Selenium execution failed.'))
        result = { ...data, id, title }
      } catch (e) {
        result = { id, title, status: 'error', message: e instanceof Error ? e.message : 'Could not execute the Selenium test.' }
      }
      if (result.status === 'passed') passed += 1
      setResults(old => [...old, result])
    }
    setNotice(`Execution finished: ${passed} of ${selected.length} passed.`)
    setExecuting(false)
    await loadData()
  }

  const exportResults = async (format: 'xlsx' | 'csv' | 'pdf') => {
    setError('')
    try {
      const response = await fetch(`${API_URL}/export/${format}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          application_url: applicationUrl.trim(),
          environment: executionMode === 'local' ? `Local machine, ${selectedBrowser}` : `${selectedBrowser} ${selectedVersion}, ${selectedOS}`,
          results,
        }),
      })
      if (!response.ok) throw new Error(messageFrom(await response.json().catch(() => null), 'Could not export the results.'))
      const url = URL.createObjectURL(await response.blob())
      const link = document.createElement('a')
      link.href = url
      link.download = `browserstack-results.${format}`
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not export the results.')
    }
  }

  const loadBuild = async (id: string) => {
    setSelectedBuild(id)
    setDetails(null)
    setError('')
    if (!id) return
    setLoading(true)
    try {
      const response = await fetch(`${API_URL}/builds/${encodeURIComponent(id)}`)
      const data = await response.json()
      if (!response.ok) throw new Error(messageFrom(data, 'Could not load build details.'))
      setDetails(data)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load build details.')
    } finally {
      setLoading(false)
    }
  }

  const sessions: Session[] = (details?.build?.sessions || [])
    .map(s => s.automation_session || {})
    .filter(Boolean)

  return (
    <section className="space-y-6">
      <header className="overflow-hidden rounded-2xl border border-line bg-surface">
        <div className="grid gap-6 p-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:p-8">
          <div>
            <div className="eyebrow flex items-center gap-2"><Cloud size={15}/> CLOUD TESTING WORKSPACE</div>
            <h1 className="mt-2 font-display text-2xl font-semibold sm:text-3xl">BrowserStack testing</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
              Test manually on remote devices or execute AI-assisted Selenium test cases directly from this page.
            </p>
          </div>
          <div className={`inline-flex items-center gap-2 self-start rounded-full border px-3 py-2 text-xs font-semibold ${
            connected ? 'border-emerald-600/20 bg-emerald-600/5 text-emerald-700' : 'border-amber-500/30 bg-amber-500/5 text-amber-700'
          }`}>
            {connected ? <CheckCircle2 size={15}/> : <CircleAlert size={15}/>}
            {connected ? 'Account connected' : 'Account not connected'}
          </div>
        </div>
        <div className="grid gap-4 border-t border-line bg-raised/40 p-5 sm:grid-cols-2 lg:grid-cols-4">
          <Step number={1} title="Connect account" description="Securely link BrowserStack." complete={connected}/>
          <Step number={2} title="Choose environment" description="Select a browser and OS." active={connected}/>
          <Step number={3} title="Run test" description="Run test steps directly from this page."/>
          <Step number={4} title="Run & review" description="Execute it and inspect the report."/>
        </div>
      </header>

      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-danger/20 bg-danger/5 p-3 text-sm text-danger">
          <CircleAlert size={17} className="mt-0.5 shrink-0"/>{error}
        </div>
      )}
      {notice && (
        <div role="status" className="flex items-start gap-2 rounded-xl border border-emerald-600/20 bg-emerald-600/5 p-3 text-sm text-emerald-700">
          <CheckCircle2 size={17} className="shrink-0"/>{notice}
        </div>
      )}

      {!connected ? (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(280px,0.9fr)]">
          <article className="card space-y-5 p-6">
            <div>
              <div className="eyebrow">Step 1 · Account setup</div>
              <h2 className="mt-1 font-display text-xl font-semibold">Connect BrowserStack</h2>
              <p className="mt-2 text-sm leading-6 text-muted">
                Enter the username and access key from your BrowserStack account. The Scenario API validates the credentials and encrypts them before saving.
              </p>
            </div>
            <label className="block text-sm font-semibold">
              BrowserStack username
              <input autoComplete="username" className="input mt-1.5 w-full" value={username} onChange={e => setUsername(e.target.value)} placeholder="Enter your BrowserStack username"/>
            </label>
            <label className="block text-sm font-semibold">
              Access key
              <div className="relative mt-1.5">
                <KeyRound size={15} className="absolute left-3 top-3 text-muted"/>
                <input autoComplete="off" type={showKey ? 'text' : 'password'} className="input w-full pl-9 pr-10" value={accessKey} onChange={e => setAccessKey(e.target.value)} placeholder="Paste your BrowserStack access key"/>
                <button type="button" onClick={() => setShowKey(v => !v)} className="absolute right-3 top-2.5 text-muted" aria-label={showKey ? 'Hide access key' : 'Show access key'}>
                  {showKey ? <EyeOff size={16}/> : <Eye size={16}/>}
                </button>
              </div>
            </label>
            <button type="button" className="btn-primary inline-flex items-center justify-center gap-2" disabled={saving || !username.trim() || !accessKey.trim()} onClick={() => void connect()}>
              {saving ? <Loader2 size={16} className="animate-spin"/> : <Wifi size={16}/>}
              {saving ? 'Connecting…' : 'Connect BrowserStack'}
            </button>
            <p className="text-xs text-muted">
              Find your credentials in <a className="font-semibold text-brand hover:underline" href="https://www.browserstack.com/accounts/settings" target="_blank" rel="noreferrer">BrowserStack Account Settings <ExternalLink size={11} className="inline"/></a>.
            </p>
          </article>
          <aside className="card space-y-4 p-6">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand/10 text-brand"><KeyRound size={21}/></div>
            <h3 className="font-display text-lg font-semibold">Why connect?</h3>
            <ul className="space-y-3 text-sm text-muted">
              <li className="flex gap-2"><CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-600"/> Load browser and operating-system combinations from your account.</li>
              <li className="flex gap-2"><CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-600"/> Read your recent Automate builds and session reports.</li>
              <li className="flex gap-2"><CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-600"/> Generate a Selenium configuration for your selected environment.</li>
            </ul>
            <div className="rounded-xl border border-line bg-raised/50 p-3 text-xs leading-5 text-muted">
              Your access key is sent to the backend for validation and encrypted storage. It is not displayed again after connecting.
            </div>
          </aside>
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="card flex items-center gap-3 p-4">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand/10 text-brand"><Monitor size={19}/></div>
              <div><p className="text-xs text-muted">Desktop combinations</p><p className="font-display text-2xl font-semibold">{desktopOptions.length}</p></div>
            </div>
            <div className="card flex items-center gap-3 p-4">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand/10 text-brand"><Smartphone size={19}/></div>
              <div><p className="text-xs text-muted">Real mobile options</p><p className="font-display text-2xl font-semibold">{mobileCount}</p></div>
            </div>
            <div className="card flex items-center gap-3 p-4">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand/10 text-brand"><Activity size={19}/></div>
              <div><p className="text-xs text-muted">Recent Automate builds</p><p className="font-display text-2xl font-semibold">{builds.length}</p></div>
            </div>
          </div>

          <article className="card overflow-hidden">
            <div className="border-b border-line p-5 sm:p-6">
              <div className="eyebrow">Step 2 · Choose testing method</div>
              <h2 className="mt-1 font-display text-xl font-semibold">How do you want to test?</h2>
              <p className="mt-1 text-sm text-muted">Choose manual testing to inspect the application yourself, or automation to prepare a repeatable Selenium test.</p>
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <button type="button" onClick={() => setActiveMode('manual')} className={`rounded-xl border p-4 text-left transition ${
                  activeMode === 'manual' ? 'border-brand bg-brand/5 ring-1 ring-brand/20' : 'border-line hover:border-brand/50'
                }`}>
                  <div className="flex items-center justify-between">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/10 text-sky-600"><Monitor size={20}/></span>
                    {activeMode === 'manual' && <CheckCircle2 size={18} className="text-brand"/>}
                  </div>
                  <p className="mt-3 font-semibold">Manual testing</p>
                  <p className="mt-1 text-xs leading-5 text-muted">Open a remote browser or device and click through your website yourself.</p>
                </button>
                <button type="button" onClick={() => setActiveMode('automation')} className={`rounded-xl border p-4 text-left transition ${
                  activeMode === 'automation' ? 'border-brand bg-brand/5 ring-1 ring-brand/20' : 'border-line hover:border-brand/50'
                }`}>
                  <div className="flex items-center justify-between">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/10 text-violet-600"><Code2 size={20}/></span>
                    {activeMode === 'automation' && <CheckCircle2 size={18} className="text-brand"/>}
                  </div>
                  <p className="mt-3 font-semibold">Automation testing</p>
                  <p className="mt-1 text-xs leading-5 text-muted">Prepare a Selenium script to perform browser actions automatically.</p>
                </button>
              </div>
            </div>

            {activeMode === 'manual' ? (
              <div className="grid gap-5 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
                <div>
                  <div className="flex items-center gap-2 text-sm font-semibold"><Monitor size={17} className="text-brand"/> BrowserStack Live</div>
                  <h3 className="mt-2 font-display text-lg font-semibold">Test by using the browser yourself</h3>
                  <p className="mt-1 max-w-2xl text-sm leading-6 text-muted">
                    BrowserStack Live opens a remote browser/device. Choose the device in BrowserStack, open your application URL, and manually check its buttons, pages and layout.
                  </p>
                  <label className="mt-4 block max-w-xl text-xs font-semibold">
                    Application URL (for your reference)
                    <input className="input mt-1.5 w-full" value={applicationUrl} onChange={e => setApplicationUrl(e.target.value)} placeholder="https://your-website.com"/>
                  </label>
                </div>
                <a href="https://live.browserstack.com/" target="_blank" rel="noreferrer" className="btn-primary inline-flex items-center justify-center gap-2">
                  Open BrowserStack Live <ExternalLink size={15}/>
                </a>
              </div>
            ) : (
              <div className="space-y-5 p-5 sm:p-6">
                <div>
                  <div className="eyebrow">Step 3 · Automation setup</div>
                  <h3 className="mt-1 font-display text-lg font-semibold">Run your Selenium test</h3>
                  <p className="mt-1 text-sm text-muted">Choose the target application, browser and execution platform. Then pick saved test cases and run them from this page.</p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <label className="text-xs font-semibold">Application URL
                    <input className="input mt-1.5 w-full" value={applicationUrl} onChange={e => setApplicationUrl(e.target.value)} placeholder="https://your-website.com"/>
                  </label>
                  <label className="text-xs font-semibold">Browser
                    <select className="input mt-1.5 w-full" value={selectedBrowser} onChange={e => setSelectedBrowser(e.target.value)}>
                      {browserNames.map(b => <option key={b} value={b}>{b}</option>)}
                    </select>
                  </label>
                  <label className="text-xs font-semibold">Operating system
                    <select className="input mt-1.5 w-full" value={selectedOS} onChange={e => setSelectedOS(e.target.value)}>
                      {osNames.map(os => <option key={os} value={os}>{os}</option>)}
                    </select>
                  </label>
                  <label className="text-xs font-semibold">Browser version
                    <select className="input mt-1.5 w-full" value={selectedVersion} onChange={e => setSelectedVersion(e.target.value)}>
                      <option value="latest">Latest</option>
                      {versions.map(v => <option key={v} value={v}>{v}</option>)}
                    </select>
                  </label>
                  <label className="text-xs font-semibold">Build name
                    <input className="input mt-1.5 w-full" value={buildName} onChange={e => setBuildName(e.target.value)} maxLength={100}/>
                  </label>
                </div>

                {!desktopOptions.length && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm text-amber-700">
                    No desktop browser combinations were returned by BrowserStack. Check that your account has Automate access, then refresh.
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-raised/50 p-3 text-xs text-muted">
                  <CheckCircle2 size={15} className="shrink-0 text-emerald-600"/>
                  Selected environment: <strong className="text-foreground">{selectedBrowser}</strong>
                  <ArrowRight size={13}/>
                  <strong className="text-foreground">{selectedOS}</strong>
                  <ArrowRight size={13}/>
                  <strong className="text-foreground">{selectedVersion}</strong>
                </div>

                <div className="rounded-2xl border border-brand/25 bg-brand/5 p-5 space-y-4">
                  <div>
                    <div className="eyebrow">Step 3 · Run directly from this page</div>
                    <h3 className="mt-1 font-display text-xl font-semibold">Automated test execution</h3>
                    <p className="mt-1 text-sm leading-6 text-muted">Select saved test cases. Gemini converts their steps into browser actions and Selenium runs them in the selected environment. No script download or terminal command is required.</p>
                  </div>
                  <label className="block max-w-sm text-xs font-semibold">Execution platform
                    <select className="input mt-1.5 w-full" value={executionMode} onChange={e => setExecutionMode(e.target.value as 'browserstack' | 'local')}>
                      <option value="browserstack">BrowserStack Cloud</option><option value="local">Local machine</option>
                    </select>
                  </label>

                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold">Saved test cases · {selectedIds.length} selected</p>
                      <div className="flex gap-2">
                        <button type="button" className="btn-secondary" onClick={() => setSelectedIds([])} disabled={executing || !selectedIds.length}>Clear</button>
                        <button type="button" className="btn-secondary inline-flex items-center gap-2" onClick={() => void loadCases()} disabled={executing || casesLoading}>
                          {casesLoading ? <Loader2 size={15} className="animate-spin"/> : <RefreshCw size={15}/>} Refresh
                        </button>
                      </div>
                    </div>
                    {casesError && <p className="text-sm text-danger">{casesError}</p>}
                    {!casesLoading && !casesError && !groups.length && <p className="rounded-xl border border-dashed border-line p-4 text-sm text-muted">No saved test cases with steps yet. Generate them in the Test Cases workspace first.</p>}
                    <div className="max-h-96 space-y-2 overflow-y-auto">{groups.map(([name, items]) => {
                      const ids = items.map(item => item.test_case_id!)
                      const count = ids.filter(id => selectedIds.includes(id)).length
                      const open = openGroups.includes(name)
                      return <div key={name} className="rounded-xl border border-line bg-surface">
                        <div className="flex items-center gap-3 p-3">
                          <input aria-label={`Select all test cases for ${name}`} type="checkbox" disabled={executing} checked={count === ids.length}
                            ref={box => { if (box) box.indeterminate = count > 0 && count < ids.length }}
                            onChange={e => { const checked = e.target.checked; setSelectedIds(old => { const rest = old.filter(x => !ids.includes(x)); return checked ? [...rest, ...ids] : rest }) }}/>
                          <button type="button" className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left" onClick={() => setOpenGroups(old => open ? old.filter(x => x !== name) : [...old, name])} aria-expanded={open}>
                            <span><span className="block text-sm font-semibold">{name}</span><span className="block text-xs text-muted">{items.length} test case(s) · {count} selected</span></span>
                            <span className="text-muted">{open ? '−' : '+'}</span>
                          </button>
                        </div>
                        {open && <div className="divide-y divide-line border-t border-line">{items.map(item => {
                          const id = item.test_case_id!
                          return <div key={id} className="p-3">
                            <div className="flex items-start gap-3">
                              <input aria-label={`Select ${id}`} className="mt-1" type="checkbox" disabled={executing} checked={selectedIds.includes(id)}
                                onChange={e => { const checked = e.target.checked; setSelectedIds(old => checked ? [...old, id] : old.filter(x => x !== id)) }}/>
                              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setPreviewId(previewId === id ? null : id)} aria-expanded={previewId === id}>
                                <span className="block text-xs font-semibold text-brand">{id} · {item.priority || 'Medium'} priority{item.review_status ? ` · ${item.review_status}` : ''}</span>
                                <span className="block text-sm">{item.title || 'Untitled test case'}</span>
                                <span className="block text-xs text-muted">{previewId === id ? 'Hide steps −' : 'View steps +'}</span>
                              </button>
                            </div>
                            {previewId === id && <pre className="mt-2 whitespace-pre-wrap rounded-lg border border-line bg-raised/50 p-3 font-sans text-xs leading-5 text-muted">{stepsText(item)}</pre>}
                          </div>
                        })}</div>}
                      </div>
                    })}</div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs text-muted">Selected test cases run one at a time.</p>
                    <button type="button" className="btn-primary inline-flex items-center justify-center gap-2" disabled={executing || !applicationUrl.trim() || !selectedIds.length || (executionMode === 'browserstack' && !connected)} onClick={() => void runAutomatedTest()}>
                      {executing ? <Loader2 size={16} className="animate-spin"/> : <Activity size={16}/>}
                      {executing ? 'Executing tests…' : 'Start Automated Execution'}
                    </button>
                  </div>
                  {executionMode === 'local' && <p className="rounded-lg border border-line bg-surface p-3 text-xs text-muted">Local execution opens a browser on the computer running the Scenario backend.</p>}
                  {results.length > 0 && !executing && <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold">Export results:</span>
                    <button type="button" className="btn-secondary" onClick={() => void exportResults('xlsx')}>Excel</button>
                    <button type="button" className="btn-secondary" onClick={() => void exportResults('csv')}>CSV</button>
                    <button type="button" className="btn-secondary" onClick={() => void exportResults('pdf')}>PDF</button>
                  </div>}
                  {results.map(result => <div key={result.id} className="rounded-xl border border-line bg-surface p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2"><p className="font-semibold">{result.title}</p><strong className={result.status === 'passed' ? 'text-emerald-700' : 'text-danger'}>{String(result.status || 'completed').toUpperCase()}</strong></div>
                    <p className="text-sm text-muted">{result.message}</p>
                    {result.session_url && <a className="text-sm font-semibold text-brand hover:underline" href={result.session_url} target="_blank" rel="noreferrer">Open BrowserStack session <ExternalLink size={12} className="inline"/></a>}
                    {Array.isArray(result.steps) && <ol className="space-y-2">{result.steps.map((item, index) => <li key={index} className="rounded-lg border border-line p-3 text-xs"><strong>Step {index + 1}: {item.action}</strong><span className="ml-2">{item.status}</span>{item.details && <p className="mt-1 text-muted">{item.details}</p>}</li>)}</ol>}
                  </div>)}
                </div>
              </div>
            )}
          </article>

          <article className="card space-y-4 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="eyebrow">Step 4 · Execution history</div>
                <h2 className="mt-1 font-display text-xl font-semibold">Automate builds & reports</h2>
                <p className="mt-1 text-sm text-muted">Review real BrowserStack Automate builds and their test sessions.</p>
              </div>
              <button type="button" className="btn-secondary inline-flex items-center gap-2" onClick={() => void loadData()} disabled={loading}>
                {loading ? <Loader2 size={15} className="animate-spin"/> : <RefreshCw size={15}/>} Refresh reports
              </button>
            </div>

            {!builds.length && (
              <div className="rounded-xl border border-dashed border-line p-7 text-center">
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-raised text-muted"><Activity size={20}/></div>
                <p className="mt-3 text-sm font-semibold">No Automate builds found yet</p>
                <p className="mx-auto mt-1 max-w-lg text-xs leading-5 text-muted">
                  Run a Selenium or Appium test using your BrowserStack account. Once BrowserStack creates a build, refresh this section to see its sessions and results.
                </p>
              </div>
            )}

            {builds.length > 0 && (
              <div className="grid gap-4 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
                <div className="space-y-2">
                  {builds.map(item => {
                    const build = item.automation_build || {}
                    return (
                      <button type="button" key={build.hashed_id} onClick={() => build.hashed_id && void loadBuild(build.hashed_id)}
                        className={`w-full rounded-xl border p-3 text-left transition hover:border-brand ${
                          selectedBuild === build.hashed_id ? 'border-brand bg-brand/5' : 'border-line bg-surface'
                        }`}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-semibold">{build.name || 'Untitled build'}</span>
                          <span className="text-[10px] uppercase text-muted">{build.status || 'unknown'}</span>
                        </div>
                        <div className="mt-1 truncate font-mono text-[10px] text-muted">{build.hashed_id}</div>
                      </button>
                    )
                  })}
                </div>
                <div className="min-w-0">
                  {loading && <div className="flex items-center gap-2 p-5 text-sm text-muted"><Loader2 size={16} className="animate-spin"/> Loading build report…</div>}
                  {details && (
                    <>
                      <div className="mb-3">
                        <h3 className="font-semibold">{details.build?.automation_build?.name || 'Build details'}</h3>
                        <p className="text-xs text-muted">{sessions.length} sessions · {details.build?.automation_build?.status || 'unknown'}</p>
                      </div>
                      <div className="space-y-2">
                        {sessions.map((session, index) => (
                          <div key={session.hashed_id || index} className="rounded-xl border border-line p-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-sm font-semibold">{session.name || 'Test session'}</span>
                              <span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${
                                /passed/i.test(session.status || '') ? 'bg-emerald-600/10 text-emerald-700' :
                                /failed|error|timeout/i.test(session.status || '') ? 'bg-danger/10 text-danger' :
                                'bg-amber-500/10 text-amber-700'
                              }`}>{session.status || 'unmarked'}</span>
                            </div>
                            <p className="mt-1 text-xs text-muted">
                              {[session.browser, session.browser_version, session.os, session.os_version, session.device].filter(Boolean).join(' · ') || 'Environment details unavailable'}
                              {typeof session.duration === 'number' ? ` · ${session.duration}s` : ''}
                            </p>
                            {session.reason && <p className="mt-1 text-xs text-muted">{session.reason}</p>}
                            <div className="mt-2 flex flex-wrap gap-3">
                              {session.browser_url && <a className="text-xs font-semibold text-brand hover:underline" href={session.browser_url} target="_blank" rel="noreferrer">Open session <ExternalLink size={11} className="inline"/></a>}
                              {session.video_url && <a className="text-xs font-semibold text-brand hover:underline" href={session.video_url} target="_blank" rel="noreferrer">Video <ExternalLink size={11} className="inline"/></a>}
                              {session.logs && <a className="text-xs font-semibold text-brand hover:underline" href={session.logs} target="_blank" rel="noreferrer">Logs <ExternalLink size={11} className="inline"/></a>}
                            </div>
                          </div>
                        ))}
                        {!sessions.length && <p className="text-sm text-muted">No sessions are attached to this build.</p>}
                      </div>
                    </>
                  )}
                  {!details && !loading && <p className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-muted">Select a build to view its sessions and results.</p>}
                </div>
              </div>
            )}
          </article>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-raised/50 p-4">
            <div>
              <p className="text-sm font-semibold">BrowserStack account</p>
              <p className="text-xs text-muted">Connected securely. Credentials are not shown in this page.</p>
            </div>
            <button type="button" className="btn-secondary inline-flex items-center gap-2" onClick={() => void disconnect()} disabled={saving}>
              {saving ? <Loader2 size={15} className="animate-spin"/> : <Unplug size={15}/>} Disconnect
            </button>
          </div>
        </>
      )}
    </section>
  )
}
