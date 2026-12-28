export type Tone = 'brand' | 'ok' | 'warn' | 'danger' | 'info'

export interface Stat {
  id: string
  label: string
  value: number
  delta: string
  dir: 'up' | 'flat'
  period: string
  icon: string
  tone: Tone
  trend: number[]
}

export interface QuickAction {
  id: string
  title: string
  hint: string
  icon: string
  primary?: boolean
}

export interface AdminAction {
  id: string
  title: string
  detail: string
  age: string
  icon: string
  tone: Tone
}

export type SetupStatus = 'Active' | 'Ready to Activate' | 'Needs Review'

export interface Project {
  id: string
  name: string
  unit: string
  owner: string | null
  setup: SetupStatus
  integrations: string[]
  activation: 'Active' | 'Draft'
}

export interface UsersAccess {
  total: { value: number; delta: string }
  rows: { id: string; label: string; value: number; note: string; icon: string; tone: Tone }[]
  roleMix: { label: string; value: number }[]
}

export type IntegrationStatus = 'Connected' | 'Attention Required' | 'Disconnected'

export interface Integration {
  id: string
  name: string
  status: IntegrationStatus
  meta: string
  sync: string
}

export interface OrgStructure {
  name: string
  branches: { id: string; label: string; count: number; unit: string; icon: string }[]
  projects: number
}

export interface GovernanceItem {
  id: string
  label: string
  status: string
  detail: string
  tone: Tone
  icon: string
}

export interface ActivityItem {
  id: string
  text: string
  who: string
  when: string
  kind: 'project' | 'integration' | 'user' | 'policy'
}

export interface DashboardData {
  org: { name: string; healthScore: number }
  stats: Stat[]
  quickActions: QuickAction[]
  adminActions: AdminAction[]
  projects: Project[]
  usersAccess: UsersAccess
  integrations: Integration[]
  orgStructure: OrgStructure
  governance: GovernanceItem[]
  activity: ActivityItem[]
}

/* ───────── Security ───────── */
export interface SecurityOverviewData {
  totalLogins: number
  failedLogins: number
  securityAlerts: number
}
export interface LoginEvent {
  id: string
  user: string
  activity: string
  ip: string
  status: 'Success' | 'Failed'
  occurredAt: string
}
export interface AuditLogEntry {
  id: string
  user: string
  action: string
  details: string
  status: string
  occurredAt: string
}
export interface SecurityAlertItem {
  id: string
  title: string
  description: string
  severity: 'High' | 'Medium' | 'Low'
  status: 'Open' | 'Reviewing' | 'Resolved'
  createdAt: string
}

/* ───────── Test design & review ───────── */
export type ScenarioStatus = 'Review' | 'Approved'
export type CaseKind = 'positive' | 'negative' | 'boundary' | 'other'
export type Priority = 'High' | 'Medium' | 'Low'

export interface Requirement {
  id: string
  title: string
  description: string
  status: 'Approved' | 'In Review' | 'Draft'
  acceptanceCriteria: string[]
}
export interface Scenario {
  id: string
  title: string
  requirementId: string
  status: ScenarioStatus
  source: 'ai' | 'manual' | 'merged' | 'imported'
  sourceCriteria: string[]
  createdAt: string
  updatedAt: string
}
export interface TestCase {
  id: string
  title: string
  scenarioId: string
  kind: CaseKind
  steps: string[]
  expectedResult: string
  priority: Priority
  testData: string
  status: 'Draft' | 'Approved'
  createdAt: string
  updatedAt: string
}
export interface TestDesignSummary {
  approvedRequirements: number
  totalRequirements: number
  scenarios: { total: number; approved: number; awaitingReview: number }
  testCases: { total: number; approved: number }
  scenarioApprovalPct: number
}
export interface GenerateScenariosResult {
  created: Scenario[]
  skippedRequirements: string[]
}
export interface ImportResult {
  scenariosImported: number
  testCasesImported: number
  mode: 'merge' | 'replace'
}
export interface TestCaseChanges {
  title?: string
  steps?: string[]
  expectedResult?: string
  priority?: Priority
  testData?: string
}
