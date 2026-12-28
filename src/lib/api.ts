import type {
  AuditLogEntry,
  DashboardData,
  GenerateScenariosResult,
  ImportResult,
  Integration,
  LoginEvent,
  Project,
  Requirement,
  Scenario,
  SecurityAlertItem,
  SecurityOverviewData,
  TestCase,
  TestCaseChanges,
  TestDesignSummary,
} from '../types'

// In dev the Vite server proxies /api to FastAPI (see vite.config.ts).
// For a production build set VITE_API_BASE to the API origin, e.g. https://api.example.com
const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? ''

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : 'Something went wrong'
}

/** FastAPI sends `detail` as a string (our errors) or a list (validation errors). */
function detailToMessage(detail: unknown, fallback: string): string {
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail)) {
    const parts = detail
      .map((d) => {
        const loc = Array.isArray(d?.loc) ? d.loc.filter((p: unknown) => p !== 'body').join('.') : ''
        return loc ? `${loc}: ${d?.msg}` : String(d?.msg ?? '')
      })
      .filter(Boolean)
    if (parts.length) return parts.join('; ')
  }
  return fallback
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  json?: unknown
  body?: FormData
  signal?: AbortSignal
}

async function request<T>(path: string, { method = 'GET', json, body, signal }: RequestOptions = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      signal,
      headers: json !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: json !== undefined ? JSON.stringify(json) : body,
    })
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e
    throw new ApiError('Can’t reach the server. Check that the backend is running.', 0)
  }
  if (!res.ok) {
    let detail: unknown
    try {
      detail = (await res.json())?.detail
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(detailToMessage(detail, `Request failed (${res.status})`), res.status)
  }
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

/* ───────── Dashboard ───────── */
export const fetchDashboard = (signal?: AbortSignal) => request<DashboardData>('/api/dashboard', { signal })

export const createProject = (body: { name: string; unit: string; owner: string | null }) =>
  request<Project>('/api/projects', { method: 'POST', json: body })

export const activateProject = (id: string) =>
  request<Project>(`/api/projects/${encodeURIComponent(id)}/activate`, { method: 'POST' })

export const resolveAdminAction = (id: string) =>
  request<void>(`/api/admin-actions/${encodeURIComponent(id)}/resolve`, { method: 'POST' })

export const reconnectIntegration = (id: string) =>
  request<Integration>(`/api/integrations/${encodeURIComponent(id)}/reconnect`, { method: 'POST' })

/* ───────── Security ───────── */
export const fetchSecurityOverview = (signal?: AbortSignal) =>
  request<SecurityOverviewData>('/api/security/overview', { signal })
export const fetchLoginActivity = (signal?: AbortSignal) =>
  request<LoginEvent[]>('/api/security/login-activity?limit=10', { signal })
export const fetchAuditLogs = (signal?: AbortSignal) =>
  request<AuditLogEntry[]>('/api/security/audit-logs?limit=10', { signal })
export const fetchSecurityAlerts = (signal?: AbortSignal) =>
  request<SecurityAlertItem[]>('/api/security/alerts?limit=10', { signal })

/* ───────── Voice ───────── */
export type UploadResult = 'sent' | 'queued'

/**
 * Posts a recorded voice note to the backend.
 * Falls back to "queued" if the backend isn't reachable.
 */
export async function uploadVoiceNote(blob: Blob): Promise<UploadResult> {
  try {
    const body = new FormData()
    body.append('audio', blob, 'voice-note.webm')
    const res = await fetch(`${API_BASE}/api/transcribe`, { method: 'POST', body })
    return res.ok ? 'sent' : 'queued'
  } catch {
    return 'queued'
  }
}

/* ───────── Test design & review ───────── */
const TD = '/api/test-design'
const id = encodeURIComponent

export const testDesignApi = {
  summary: (signal?: AbortSignal) => request<TestDesignSummary>(`${TD}/summary`, { signal }),
  requirements: (signal?: AbortSignal) => request<Requirement[]>(`${TD}/requirements`, { signal }),
  scenarios: (signal?: AbortSignal) => request<Scenario[]>(`${TD}/scenarios`, { signal }),
  testCases: (signal?: AbortSignal) => request<TestCase[]>(`${TD}/test-cases`, { signal }),

  generateScenarios: (requirementIds: string[]) =>
    request<GenerateScenariosResult>(`${TD}/generate`, { method: 'POST', json: { requirementIds } }),
  renameScenario: (scenarioId: string, title: string) =>
    request<Scenario>(`${TD}/scenarios/${id(scenarioId)}`, { method: 'PATCH', json: { title } }),
  approveScenario: (scenarioId: string) =>
    request<Scenario>(`${TD}/scenarios/${id(scenarioId)}/approve`, { method: 'POST' }),
  deleteScenario: (scenarioId: string) =>
    request<void>(`${TD}/scenarios/${id(scenarioId)}`, { method: 'DELETE' }),
  mergeScenarios: (scenarioIds: string[]) =>
    request<Scenario>(`${TD}/scenarios/merge`, { method: 'POST', json: { scenarioIds } }),

  generateCases: (scenarioId: string, replace: boolean) =>
    request<TestCase[]>(`${TD}/scenarios/${id(scenarioId)}/test-cases/generate`, {
      method: 'POST',
      json: { count: 3, replace },
    }),
  updateCase: (caseId: string, changes: TestCaseChanges) =>
    request<TestCase>(`${TD}/test-cases/${id(caseId)}`, { method: 'PATCH', json: changes }),
  approveCase: (caseId: string) => request<TestCase>(`${TD}/test-cases/${id(caseId)}/approve`, { method: 'POST' }),
  deleteCase: (caseId: string) => request<void>(`${TD}/test-cases/${id(caseId)}`, { method: 'DELETE' }),

  importFile: (file: File, mode: 'merge' | 'replace') => {
    const body = new FormData()
    body.append('file', file)
    return request<ImportResult>(`${TD}/import?mode=${mode}`, { method: 'POST', body })
  },
  exportBundleUrl: () => `${API_BASE}${TD}/export`,
  exportCasesUrl: (format: 'csv' | 'json') => `${API_BASE}${TD}/test-cases/export?format=${format}`,
}
