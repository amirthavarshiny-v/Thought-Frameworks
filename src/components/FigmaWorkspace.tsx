import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowUpRight,
  CheckCircle2,
  CloudUpload,
  Database,
  ExternalLink,
  Figma,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  WandSparkles,
} from 'lucide-react'
import {
  getCurrentPrototype,
  subscribeToCurrentPrototype,
  type PrototypeWorkspaceImage,
  type PrototypeWorkspaceScreen,
  type PrototypeWorkspaceSnapshot,
} from '../lib/prototypeWorkspace'

const API = (import.meta.env.VITE_API_BASE as string | undefined) ?? ''
const DEFAULT_FIGMA_URL = 'https://www.figma.com/design/KjGEBxnios1PACGKZYpJT2/Untitled?node-id=0-1&t=49uOUJ0DkvdvBBu6-1'

type SavedPrototypeSummary = {
  id: string
  project_name: string
  summary?: string
  screen_count: number
  image_count: number
  updated_at?: string
}

type WorkspaceProject = {
  key: string
  source: 'generator' | 'database'
  id?: string
  project_name: string
  summary?: string
  plan: {
    project_name: string
    summary?: string
    screens: PrototypeWorkspaceScreen[]
  }
  requirement_text?: string
  images: PrototypeWorkspaceImage[]
}

function toWorkspaceProject(
  snapshot: PrototypeWorkspaceSnapshot | null,
): WorkspaceProject | null {
  if (!snapshot) return null
  return {
    key: `generator:${snapshot.project_name}`,
    source: 'generator',
    id: snapshot.prototype_id || undefined,
    project_name: snapshot.project_name,
    summary: snapshot.summary,
    plan: snapshot.plan,
    requirement_text: snapshot.requirement_text,
    images: snapshot.images,
  }
}

function toEmbedUrl(value: string): string | null {
  try {
    const url = new URL(value.trim())
    if (!/^https?:$/.test(url.protocol)) return null
    if (!/^(?:(?:www|embed)\.)?figma\.com$/i.test(url.hostname)) return null

    const match = url.pathname.match(/^\/(design|file|proto|board|slides|deck)\/([a-zA-Z0-9]{10,128})(?:\/|$)/)
    if (!match) return null

    url.protocol = 'https:'
    if (match[1] === 'file') url.pathname = url.pathname.replace(/^\/file\//, '/design/')
    url.hostname = 'embed.figma.com'
    url.searchParams.set('embed-host', 'thought-frameworks')
    return url.toString()
  } catch {
    return null
  }
}

export default function FigmaWorkspace({
  onOpenGenerator,
}: {
  onOpenGenerator: () => void
}) {
  const [source, setSource] = useState<'generator' | 'database'>('generator')
  const [currentSnapshot, setCurrentSnapshot] = useState(getCurrentPrototype())
  const [savedPrototypes, setSavedPrototypes] = useState<SavedPrototypeSummary[]>([])
  const [selectedSavedId, setSelectedSavedId] = useState('')
  const [databaseProject, setDatabaseProject] = useState<WorkspaceProject | null>(null)
  const [loadingList, setLoadingList] = useState(false)
  const [loadingProject, setLoadingProject] = useState(false)
  const [error, setError] = useState('')
  const [figmaUrl, setFigmaUrl] = useState(DEFAULT_FIGMA_URL)
  const [embedVisible, setEmbedVisible] = useState(false)
  const [bridgeStatus, setBridgeStatus] = useState<{ connected: boolean; queued_jobs: number; active_jobs: number; last_job?: { status?: string; message?: string; project_name?: string } | null } | null>(null)
  const [pushingToFigma, setPushingToFigma] = useState(false)
  const [exportingPdf, setExportingPdf] = useState(false)
  const [linkedPrototypeId, setLinkedPrototypeId] = useState('')
  const [bridgeMessage, setBridgeMessage] = useState('')

  const currentProject = useMemo(
    () => toWorkspaceProject(currentSnapshot),
    [currentSnapshot],
  )
  const activeProject = source === 'generator' ? currentProject : databaseProject
  const embedUrl = useMemo(() => toEmbedUrl(figmaUrl), [figmaUrl])
  const storageKey = activeProject
    ? `thought-frameworks:figma-url:${activeProject.key}`
    : 'thought-frameworks:figma-url:unselected'

  useEffect(() => subscribeToCurrentPrototype(setCurrentSnapshot), [])

  useEffect(() => {
    setLinkedPrototypeId(activeProject?.id || '')
  }, [activeProject?.key, activeProject?.id])

  const refreshSavedPrototypes = useCallback(async () => {
    setLoadingList(true)
    setError('')
    try {
      const response = await fetch(`${API}/api/prototypes/saved`)
      const payload = await response.json().catch(() => [])
      if (!response.ok) {
        throw new Error(payload?.detail || `Could not load saved prototypes (${response.status}).`)
      }
      const list = Array.isArray(payload) ? payload as SavedPrototypeSummary[] : []
      setSavedPrototypes(list)
      if (!selectedSavedId && list.length) setSelectedSavedId(list[0].id)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load saved prototypes.')
    } finally {
      setLoadingList(false)
    }
  }, [selectedSavedId])

  useEffect(() => {
    void refreshSavedPrototypes()
  }, [refreshSavedPrototypes])

  useEffect(() => {
    let active = true
    async function loadSelectedProject() {
      if (source !== 'database' || !selectedSavedId) {
        setDatabaseProject(null)
        return
      }
      setLoadingProject(true)
      setError('')
      try {
        const response = await fetch(
          `${API}/api/prototypes/saved/${encodeURIComponent(selectedSavedId)}`,
        )
        const payload = await response.json().catch(() => ({}))
        if (!response.ok) {
          throw new Error(payload?.detail || `Could not load prototype (${response.status}).`)
        }
        const plan = payload.plan
        if (!plan || !Array.isArray(plan.screens)) {
          throw new Error('The saved database record does not contain a valid screen list.')
        }
        const images: PrototypeWorkspaceImage[] = (Array.isArray(payload.images) ? payload.images : [])
          .filter((item: unknown) => Boolean(item && typeof item === 'object'))
          .map((item: any) => ({
            screen_index: Number(item.screen_index),
            screen_name: String(item.screen_name || ''),
            data_url: String(item.data_url || ''),
          }))
          .filter((item: PrototypeWorkspaceImage) => item.data_url.startsWith('data:image/'))

        if (active) {
          setDatabaseProject({
            key: `database:${payload.id}`,
            source: 'database',
            id: payload.id,
            project_name: payload.project_name || plan.project_name || 'Saved prototype',
            summary: payload.summary || plan.summary,
            plan,
            requirement_text: payload.requirement_text || '',
            images,
          })
        }
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : 'Could not load the saved prototype.')
      } finally {
        if (active) setLoadingProject(false)
      }
    }
    void loadSelectedProject()
    return () => { active = false }
  }, [source, selectedSavedId])

  useEffect(() => {
    try {
      setFigmaUrl(localStorage.getItem(storageKey) || DEFAULT_FIGMA_URL)
    } catch {
      setFigmaUrl(DEFAULT_FIGMA_URL)
    }
    setEmbedVisible(false)
  }, [storageKey])

  useEffect(() => {
    try {
      if (figmaUrl.trim()) localStorage.setItem(storageKey, figmaUrl.trim())
      else localStorage.removeItem(storageKey)
    } catch {
      // The Figma URL remains usable for this page even if browser storage is disabled.
    }
  }, [figmaUrl, storageKey])

  const refreshBridgeStatus = useCallback(async () => {
    try {
      const response = await fetch(`${API}/api/prototypes/figma/bridge/status`)
      if (!response.ok) return
      const payload = await response.json()
      setBridgeStatus(payload)
    } catch {
      setBridgeStatus(null)
    }
  }, [])

  useEffect(() => {
    void refreshBridgeStatus()
    const timer = window.setInterval(() => { void refreshBridgeStatus() }, 4000)
    return () => window.clearInterval(timer)
  }, [refreshBridgeStatus])

  const sendPrototypeToFigma = async () => {
    if (!activeProject) return
    if (!embedUrl) {
      setError('Add a valid Figma Design file URL before sending the prototype.')
      return
    }
    if (!activeProject.images.length) {
      setError('This prototype has no screen images to send. Generate or import the screen mockups first.')
      return
    }

    setPushingToFigma(true)
    setError('')
    setBridgeMessage('')
    try {
      const saveBody = {
        ...(activeProject.id ? { id: activeProject.id } : {}),
        plan: activeProject.plan,
        requirement_text: activeProject.requirement_text || '',
        images: activeProject.images,
      }
      const saveResponse = await fetch(`${API}/api/prototypes/saved`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(saveBody),
      })
      const savedPayload = await saveResponse.json().catch(() => ({}))
      if (!saveResponse.ok || !savedPayload.id) {
        throw new Error(savedPayload?.detail || `Could not save prototype before Figma sync (${saveResponse.status}).`)
      }

      setLinkedPrototypeId(savedPayload.id)
      const pushResponse = await fetch(`${API}/api/prototypes/figma/push`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prototype_id: savedPayload.id, figma_url: figmaUrl.trim() }),
      })
      const pushPayload = await pushResponse.json().catch(() => ({}))
      if (!pushResponse.ok) {
        throw new Error(pushPayload?.detail || `Could not queue Figma sync (${pushResponse.status}).`)
      }
      setBridgeMessage(`Queued ${pushPayload.screen_count} screen(s) from “${pushPayload.project_name}”. The Figma Bridge plugin will place them when it is running in the target file.`)
      void refreshSavedPrototypes()
      void refreshBridgeStatus()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send the prototype to Figma.')
    } finally {
      setPushingToFigma(false)
    }
  }



  const reloadSavedVersion = async () => {
    const prototypeId = activeProject?.id || linkedPrototypeId
    if (!prototypeId) {
      setError('Save or send this prototype to Figma first.')
      return
    }
    setError('')
    try {
      const response = await fetch(`${API}/api/prototypes/saved/${encodeURIComponent(prototypeId)}`)
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload?.detail || `Could not reload saved prototype (${response.status}).`)
      const images: PrototypeWorkspaceImage[] = (Array.isArray(payload.images) ? payload.images : [])
        .map((item: any) => ({
          screen_index: Number(item.screen_index),
          screen_name: String(item.screen_name || ''),
          data_url: String(item.data_url || ''),
        }))
        .filter((item: PrototypeWorkspaceImage) => item.data_url.startsWith('data:image/'))
      setDatabaseProject({
        key: `database:${payload.id}`,
        source: 'database',
        id: payload.id,
        project_name: payload.project_name || payload.plan?.project_name || 'Saved prototype',
        summary: payload.summary || payload.plan?.summary,
        plan: payload.plan,
        requirement_text: payload.requirement_text || '',
        images,
      })
      setSelectedSavedId(payload.id)
      setSource('database')
      setBridgeMessage('Reloaded the latest saved images from the database.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not reload the saved prototype.')
    }
  }

  const downloadLatestPdf = async () => {
    const prototypeId = activeProject?.id || linkedPrototypeId
    if (!prototypeId) {
      setError('Send this prototype to Figma or save it to the database first.')
      return
    }
    setExportingPdf(true)
    setError('')
    try {
      const savedResponse = await fetch(`${API}/api/prototypes/saved/${encodeURIComponent(prototypeId)}`)
      const savedPayload = await savedResponse.json().catch(() => ({}))
      if (!savedResponse.ok) throw new Error(savedPayload?.detail || `Could not reload the saved prototype (${savedResponse.status}).`)

      const pdfResponse = await fetch(`${API}/api/prototypes/pdf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          plan: savedPayload.plan,
          requirement_text: savedPayload.requirement_text || '',
          images: savedPayload.images || [],
        }),
      })
      if (!pdfResponse.ok) {
        const errorPayload = await pdfResponse.json().catch(() => ({}))
        throw new Error(errorPayload?.detail || `PDF export failed (${pdfResponse.status}).`)
      }
      const blob = await pdfResponse.blob()
      const objectUrl = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      const safeName = String(savedPayload.project_name || 'Thought-Frameworks-Prototype')
        .replace(/[^a-z0-9-_]+/gi, '-')
        .replace(/^-+|-+$/g, '')
      anchor.href = objectUrl
      anchor.download = `${safeName || 'Thought-Frameworks-Prototype'}-Latest.pdf`
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      URL.revokeObjectURL(objectUrl)
      setBridgeMessage('Downloaded the latest PDF using the saved database screen images.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not export the latest PDF.')
    } finally {
      setExportingPdf(false)
    }
  }

  const screenImages = useMemo(() => {
    if (!activeProject) return []
    const byIndex = new Map<number, PrototypeWorkspaceImage>(activeProject.images.map(image => [image.screen_index, image] as [number, PrototypeWorkspaceImage]))
    return activeProject.plan.screens.map((screen, index) => ({
      index,
      name: screen.name,
      purpose: screen.purpose || '',
      image: byIndex.get(index)?.data_url || '',
    }))
  }, [activeProject])

  const openFigma = () => {
    if (figmaUrl) window.open(figmaUrl, '_blank', 'noopener,noreferrer')
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="eyebrow">Design workspace</div>
          <h1 className="mt-1 flex items-center gap-2 font-display text-2xl font-semibold">
            <Figma size={25} className="text-brand" /> Figma Workspace
          </h1>
          <p className="mt-1 max-w-3xl text-sm text-muted">
            Bring a prototype from the AI generator or saved database projects, then view its Figma file here.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refreshSavedPrototypes()}
          disabled={loadingList}
          className="btn-secondary flex items-center gap-2 text-xs"
        >
          {loadingList ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
          Refresh database
        </button>
      </div>

      <section className="card space-y-4 p-5">
        <div>
          <h2 className="font-display text-lg font-semibold">1. Choose prototype source</h2>
          <p className="mt-1 text-xs text-muted">Use the prototype currently open in AI Prototype Generator or load one saved in the database.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => { setSource('generator'); setError('') }}
            className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold ${source === 'generator' ? 'bg-brand text-white' : 'bg-raised text-muted hover:text-ink'}`}
          >
            <WandSparkles size={16} /> Current AI Prototype
          </button>
          <button
            type="button"
            onClick={() => { setSource('database'); setError('') }}
            className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold ${source === 'database' ? 'bg-brand text-white' : 'bg-raised text-muted hover:text-ink'}`}
          >
            <Database size={16} /> Saved Database
          </button>
        </div>

        {source === 'database' && (
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            <label className="block min-w-0">
              <span className="mb-2 block text-xs font-semibold text-muted">SAVED PROTOTYPE</span>
              <select
                value={selectedSavedId}
                onChange={e => setSelectedSavedId(e.target.value)}
                className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm"
              >
                <option value="">Choose a saved prototype</option>
                {savedPrototypes.map(item => (
                  <option key={item.id} value={item.id}>
                    {item.project_name} · {item.screen_count} screens · {item.image_count} images
                  </option>
                ))}
              </select>
            </label>
            <div className="text-xs text-muted">
              {loadingProject ? 'Loading selected project…' : `${savedPrototypes.length} saved project(s)`}
            </div>
          </div>
        )}

        {error && (
          <div role="alert" className="rounded-xl bg-danger/10 p-3 text-sm text-danger">{error}</div>
        )}

        {!activeProject && !loadingProject && source === 'generator' && (
          <div className="rounded-2xl border border-dashed border-line bg-raised p-6 text-center">
            <WandSparkles size={26} className="mx-auto text-brand" />
            <h3 className="mt-2 font-semibold">No current prototype found</h3>
            <p className="mt-1 text-sm text-muted">Generate or load a prototype in AI Prototype Generator first. It will appear here automatically while this app session is open.</p>
            <button type="button" onClick={onOpenGenerator} className="btn-primary mt-4">Open AI Prototype Generator</button>
          </div>
        )}

        {!activeProject && !loadingProject && source === 'database' && (
          <div className="rounded-2xl border border-dashed border-line bg-raised p-6 text-center">
            <Database size={26} className="mx-auto text-brand" />
            <h3 className="mt-2 font-semibold">Choose a saved prototype</h3>
            <p className="mt-1 text-sm text-muted">Save a prototype from AI Prototype Generator first, then select it here.</p>
          </div>
        )}

        {activeProject && (
          <div className="rounded-2xl border border-line bg-raised p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs font-semibold text-brand">
                  {activeProject.source === 'database' ? <Database size={14} /> : <WandSparkles size={14} />}
                  {activeProject.source === 'database' ? 'Loaded from saved database' : 'Loaded from AI Prototype Generator'}
                </div>
                <h3 className="mt-1 truncate font-display text-lg font-semibold">{activeProject.project_name}</h3>
                <p className="mt-1 text-sm text-muted">{activeProject.summary || `${activeProject.plan.screens.length} generated screen(s)`}</p>
              </div>
              <div className="rounded-lg bg-surface px-3 py-2 text-xs text-muted">
                {activeProject.plan.screens.length} screens · {activeProject.images.length} images
              </div>
            </div>
            {activeProject.requirement_text && (
              <details className="mt-3 rounded-xl border border-line bg-surface p-3">
                <summary className="cursor-pointer text-xs font-semibold">View original requirements</summary>
                <p className="mt-2 whitespace-pre-wrap text-sm text-muted">{activeProject.requirement_text}</p>
              </details>
            )}
          </div>
        )}
      </section>

      <section className="card space-y-4 p-5">
        <div>
          <h2 className="font-display text-lg font-semibold">2. Connect a Figma file</h2>
          <p className="mt-1 text-xs text-muted">
            Your Figma Design file is prefilled. Open it in Figma and run the local Thought Frameworks Bridge plugin before sending screens. The preview below remains a view-only embed.
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            value={figmaUrl}
            onChange={e => setFigmaUrl(e.target.value)}
            placeholder="https://www.figma.com/design/…"
            className="min-w-0 flex-1 rounded-xl border border-line bg-bg/60 px-3 py-2.5 text-sm outline-none focus:border-brand"
            aria-label="Figma design or prototype URL"
          />
          <button
            type="button"
            onClick={() => setEmbedVisible(true)}
            disabled={!embedUrl}
            className="btn-primary flex items-center justify-center gap-2 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Figma size={15} /> Show in workspace
          </button>
          <button
            type="button"
            onClick={openFigma}
            disabled={!figmaUrl.trim() || !embedUrl}
            className="btn-secondary flex items-center justify-center gap-2 disabled:opacity-40"
          >
            Open in Figma <ExternalLink size={14} />
          </button>
        </div>
        {figmaUrl.trim() && !embedUrl && (
          <p className="text-xs text-danger">That doesn't look like a supported Figma file or prototype URL. Paste its Share → Copy link URL.</p>
        )}
        {embedUrl && embedVisible && (
          <div className="overflow-hidden rounded-xl border border-line bg-raised">
            <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
              <span className="text-xs font-semibold">Figma preview</span>
              <a href={figmaUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs font-semibold text-brand hover:underline">
                Edit in Figma <ArrowUpRight size={13} />
              </a>
            </div>
            <iframe
              src={embedUrl}
              title="Figma design embed"
              className="h-[640px] w-full bg-white"
              allow="fullscreen; clipboard-read; clipboard-write"
              allowFullScreen
              loading="lazy"
            />
            <p className="border-t border-line px-3 py-2 text-[11px] text-muted">
              Figma embeds are for viewing. Select “Edit in Figma” to change layers in the full Figma editor.
            </p>
          </div>
        )}
        <p className="text-[11px] leading-5 text-muted">
          The Figma URL is remembered in this browser for the selected prototype. It is not written into the shared database.
        </p>
      </section>

      {activeProject && (
        <section className="card space-y-4 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold">3. Live sync with Figma</h2>
              <p className="mt-1 text-xs text-muted">
                Keep the Thought Frameworks Figma Bridge plugin open in the target Figma file. Screens are sent directly to its canvas; no manual PNG export/import is needed.
              </p>
            </div>
            <span className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold ${bridgeStatus?.connected ? 'bg-emerald-500/10 text-emerald-600' : 'bg-raised text-muted'}`}>
              <span className={`h-2 w-2 rounded-full ${bridgeStatus?.connected ? 'bg-emerald-500' : 'bg-slate-400'}`} />
              {bridgeStatus?.connected ? 'Figma plugin connected' : 'Figma plugin not detected'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void sendPrototypeToFigma()}
              disabled={pushingToFigma || !activeProject.images.length}
              className="btn-primary flex items-center gap-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {pushingToFigma ? <Loader2 size={15} className="animate-spin" /> : <CloudUpload size={15} />}
              Send screens to Figma
            </button>
            <button
              type="button"
              onClick={() => void reloadSavedVersion()}
              disabled={!(activeProject.id || linkedPrototypeId)}
              className="btn-secondary flex items-center gap-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RefreshCw size={15} />
              Reload from database
            </button>
            <button
              type="button"
              onClick={() => void downloadLatestPdf()}
              disabled={exportingPdf || !(activeProject.id || linkedPrototypeId)}
              className="btn-secondary flex items-center gap-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {exportingPdf ? <Loader2 size={15} className="animate-spin" /> : <ImageIcon size={15} />}
              Download latest PDF
            </button>
            <span className="text-xs text-muted">
              {bridgeStatus?.queued_jobs ? `${bridgeStatus.queued_jobs} job(s) waiting` : bridgeStatus?.active_jobs ? 'A sync is in progress' : 'Ready for a sync'}
            </span>
          </div>
          {bridgeMessage && (
            <div className="flex items-start gap-2 rounded-xl bg-emerald-500/10 p-3 text-sm text-emerald-700">
              <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
              <span>{bridgeMessage}</span>
            </div>
          )}
          <div className="rounded-xl border border-line bg-raised p-3 text-xs leading-5 text-muted">
            <strong className="text-ink">Two-way workflow:</strong> send the screens here, edit the image layers in Figma, then use “Sync selected screens back” inside the Figma Bridge plugin. The edited screen images replace the matching database images, so the next PDF export uses the latest version.
          </div>
        </section>
      )}

      {activeProject && (
        <section className="card space-y-4 p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold">4. Prototype screens from this source</h2>
              <p className="mt-1 text-xs text-muted">Each saved/generated screen is kept in its own row, with its matching image.</p>
            </div>
            <span className="rounded-lg bg-raised px-3 py-2 text-xs text-muted">{screenImages.length} screens</span>
          </div>
          {screenImages.length ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {screenImages.map(screen => (
                <article key={`${screen.index}:${screen.name}`} className="overflow-hidden rounded-xl border border-line bg-surface">
                  <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
                    <span className="truncate text-sm font-semibold">{screen.name}</span>
                    <span className="shrink-0 text-[10px] text-muted">Screen {screen.index + 1}</span>
                  </div>
                  <div className="flex min-h-[180px] items-center justify-center bg-raised p-3">
                    {screen.image ? (
                      <img src={screen.image} alt={`${screen.name} screen`} className="max-h-[360px] max-w-full rounded-lg object-contain" />
                    ) : (
                      <div className="text-center text-xs text-muted">
                        <ImageIcon size={24} className="mx-auto mb-2 opacity-50" />
                        No image saved for this screen
                      </div>
                    )}
                  </div>
                  {screen.purpose && <p className="px-3 py-2 text-xs text-muted">{screen.purpose}</p>}
                </article>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-muted">
              No screens were found in this prototype.
            </div>
          )}
        </section>
      )}
    </div>
  )
}
