import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { Download, X } from 'lucide-react'
import type { Priority, Requirement, Scenario, TestCase, TestCaseChanges } from '../types'
import { testDesignApi } from '../lib/api'
import { Pill } from './ui'

/* ───────── shared bits ───────── */
export function Modal({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string
  onClose: () => void
  children: ReactNode
  wide?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    ref.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`max-h-[90vh] w-full overflow-y-auto rounded-3xl border border-line bg-surface p-6 shadow-lift outline-none ${
          wide ? 'max-w-2xl' : 'max-w-md'
        }`}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 id={titleId} className="font-display text-xl font-semibold tracking-tight">
            {title}
          </h2>
          <button onClick={onClose} className="icon-btn !h-9 !w-9 shrink-0" aria-label="Close">
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

/** Two-step button for destructive actions: first click arms it, second confirms. */
function ConfirmButton({
  label,
  confirmLabel = 'Click again to confirm',
  onConfirm,
  disabled,
  className = 'btn-ghost',
}: {
  label: string
  confirmLabel?: string
  onConfirm: () => void
  disabled?: boolean
  className?: string
}) {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!armed) return
    const t = window.setTimeout(() => setArmed(false), 3500)
    return () => window.clearTimeout(t)
  }, [armed])
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => (armed ? onConfirm() : setArmed(true))}
      className={`${className} ${armed ? '!border-danger !bg-danger/10 !text-danger' : ''}`}
    >
      {armed ? confirmLabel : label}
    </button>
  )
}

const field = 'mt-1.5 w-full rounded-xl border border-line bg-raised p-3 text-sm'
const KINDS = ['positive', 'negative', 'boundary']

/* ───────── scenario ───────── */
export function ScenarioModal({
  scenario,
  cases,
  requirementTitle,
  busy,
  onClose,
  onRename,
  onApprove,
  onDelete,
  onGenerateCases,
  onOpenCase,
}: {
  scenario: Scenario
  cases: TestCase[]
  requirementTitle?: string
  busy: boolean
  onClose: () => void
  onRename: (title: string) => void
  onApprove: () => void
  onDelete: () => void
  onGenerateCases: (replace: boolean) => void
  onOpenCase: (id: string) => void
}) {
  const [title, setTitle] = useState(scenario.title)
  const changed = title.trim() !== scenario.title && title.trim().length > 0
  const allKinds = KINDS.every((k) => cases.some((c) => c.kind === k))

  return (
    <Modal title={`${scenario.id} · Review scenario`} onClose={onClose} wide>
      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs text-muted">
        <span className="rounded-full bg-raised px-2.5 py-1 font-mono">{scenario.requirementId}</span>
        {requirementTitle && <span>{requirementTitle}</span>}
        <span>·</span>
        <span className="capitalize">{scenario.source === 'ai' ? 'AI generated' : scenario.source}</span>
        <Pill tone={scenario.status === 'Approved' ? 'ok' : 'warn'} className="ml-auto">
          {scenario.status}
        </Pill>
      </div>

      <label className="block text-sm font-semibold">
        Scenario title
        <div className="flex gap-2">
          <input
            value={title}
            maxLength={200}
            onChange={(e) => setTitle(e.target.value)}
            className={`${field} font-normal`}
          />
          <button
            type="button"
            disabled={!changed || busy}
            onClick={() => onRename(title.trim())}
            className="btn-primary mt-1.5 shrink-0"
          >
            Save
          </button>
        </div>
      </label>
      {scenario.status === 'Approved' && changed && (
        <p className="mt-2 text-xs text-warn">Saving a new title sends this scenario back to review.</p>
      )}

      <div className="mb-2 mt-6 flex items-center justify-between">
        <h3 className="text-sm font-semibold">Test cases ({cases.length})</h3>
      </div>
      {cases.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line p-4 text-center text-sm text-muted">
          No test cases yet. Generate them once the scenario looks right.
        </p>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line">
          {cases.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
              <span className="min-w-0 text-[13px]">
                <span className="font-mono text-[11.5px] text-muted">{c.id}</span> · {c.title}
              </span>
              <button className="btn-ghost shrink-0 !py-1" onClick={() => onOpenCase(c.id)}>
                Open
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <ConfirmButton
          label="Remove scenario"
          confirmLabel="Remove scenario and its test cases?"
          disabled={busy}
          onConfirm={onDelete}
          className="btn-ghost !text-danger"
        />
        <div className="flex flex-wrap gap-2">
          {cases.length > 0 && (
            <ConfirmButton
              label="Regenerate cases"
              confirmLabel="Replace existing cases?"
              disabled={busy}
              onConfirm={() => onGenerateCases(true)}
            />
          )}
          <button
            className="btn-ghost"
            disabled={busy || allKinds}
            title={allKinds ? 'Positive, negative and boundary cases already exist' : undefined}
            onClick={() => onGenerateCases(false)}
          >
            Generate test cases
          </button>
          {scenario.status !== 'Approved' && (
            <button className="btn-primary" disabled={busy} onClick={onApprove}>
              Approve scenario
            </button>
          )}
        </div>
      </div>
    </Modal>
  )
}

/* ───────── test case ───────── */
export function CaseModal({
  testCase,
  busy,
  onClose,
  onSave,
  onApprove,
  onDelete,
}: {
  testCase: TestCase
  busy: boolean
  onClose: () => void
  onSave: (changes: TestCaseChanges) => void
  onApprove: () => void
  onDelete: () => void
}) {
  const [title, setTitle] = useState(testCase.title)
  const [steps, setSteps] = useState(testCase.steps.join('\n'))
  const [expected, setExpected] = useState(testCase.expectedResult)
  const [priority, setPriority] = useState<Priority>(testCase.priority)
  const [data, setData] = useState(testCase.testData)
  const [problem, setProblem] = useState<string | null>(null)

  const stepList = useMemo(() => steps.split('\n').map((s) => s.trim()).filter(Boolean), [steps])

  const changes = useMemo(() => {
    const c: TestCaseChanges = {}
    if (title.trim() !== testCase.title) c.title = title.trim()
    if (JSON.stringify(stepList) !== JSON.stringify(testCase.steps)) c.steps = stepList
    if (expected.trim() !== testCase.expectedResult) c.expectedResult = expected.trim()
    if (priority !== testCase.priority) c.priority = priority
    if (data.trim() !== testCase.testData) c.testData = data.trim()
    return c
  }, [title, stepList, expected, priority, data, testCase])
  const dirty = Object.keys(changes).length > 0

  const save = () => {
    if (!title.trim()) return setProblem('Title is required')
    if (stepList.length === 0) return setProblem('Add at least one step')
    setProblem(null)
    onSave(changes)
  }

  return (
    <Modal title={`${testCase.id} · Test case`} onClose={onClose} wide>
      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs text-muted">
        <span className="rounded-full bg-raised px-2.5 py-1 font-mono">{testCase.scenarioId}</span>
        <span className="capitalize">{testCase.kind} case</span>
        <Pill tone={testCase.status === 'Approved' ? 'ok' : 'warn'} className="ml-auto">
          {testCase.status}
        </Pill>
      </div>

      <div className="space-y-4">
        <label className="block text-sm font-semibold">
          Title
          <input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} className={`${field} font-normal`} />
        </label>
        <label className="block text-sm font-semibold">
          Steps <span className="font-normal text-muted">(one per line)</span>
          <textarea
            rows={5}
            value={steps}
            onChange={(e) => setSteps(e.target.value)}
            className={`${field} font-normal`}
          />
        </label>
        <label className="block text-sm font-semibold">
          Expected result
          <textarea
            rows={2}
            value={expected}
            onChange={(e) => setExpected(e.target.value)}
            className={`${field} font-normal`}
          />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-semibold">
            Priority
            <select value={priority} onChange={(e) => setPriority(e.target.value as Priority)} className={`${field} font-normal`}>
              {(['High', 'Medium', 'Low'] as const).map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-semibold">
            Test data
            <input value={data} onChange={(e) => setData(e.target.value)} className={`${field} font-normal`} />
          </label>
        </div>
      </div>

      {problem && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {problem}
        </p>
      )}
      {testCase.status === 'Approved' && dirty && (
        <p className="mt-3 text-xs text-warn">Saving changes sets this test case back to Draft.</p>
      )}

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <ConfirmButton label="Remove" confirmLabel="Remove test case?" disabled={busy} onConfirm={onDelete} className="btn-ghost !text-danger" />
        <div className="flex gap-2">
          <button className="btn-ghost" disabled={!dirty || busy} onClick={save}>
            Save changes
          </button>
          {testCase.status !== 'Approved' && (
            <button className="btn-primary" disabled={dirty || busy} title={dirty ? 'Save your changes first' : undefined} onClick={onApprove}>
              Approve
            </button>
          )}
        </div>
      </div>
    </Modal>
  )
}

/* ───────── generate scenarios ───────── */
export function GenerateModal({
  requirements,
  scenarios,
  busy,
  onClose,
  onGenerate,
}: {
  requirements: Requirement[]
  scenarios: Scenario[]
  busy: boolean
  onClose: () => void
  onGenerate: (requirementIds: string[]) => void
}) {
  const rows = useMemo(
    () =>
      requirements.map((r) => {
        const covered = new Set(scenarios.filter((s) => s.requirementId === r.id).flatMap((s) => s.sourceCriteria))
        const open = r.acceptanceCriteria.filter((c) => !covered.has(c)).length
        return { r, open, eligible: r.status === 'Approved' && open > 0 }
      }),
    [requirements, scenarios],
  )
  const [picked, setPicked] = useState<Set<string>>(() => new Set(rows.filter((x) => x.eligible).map((x) => x.r.id)))
  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev)
      if (!next.delete(id)) next.add(id)
      return next
    })

  return (
    <Modal title="Generate scenarios" onClose={onClose}>
      <p className="mb-4 text-sm text-muted">
        Scenarios are generated from acceptance criteria that don’t have one yet. Only approved requirements are eligible, and
        every new scenario starts in review.
      </p>
      <ul className="space-y-2">
        {rows.map(({ r, open, eligible }) => (
          <li key={r.id}>
            <label
              className={`flex items-start gap-3 rounded-xl border border-line p-3 text-sm ${
                eligible ? 'cursor-pointer hover:bg-raised' : 'opacity-60'
              }`}
            >
              <input
                type="checkbox"
                className="mt-1 accent-[rgb(var(--brand))]"
                disabled={!eligible}
                checked={picked.has(r.id) && eligible}
                onChange={() => toggle(r.id)}
              />
              <span className="min-w-0">
                <span className="font-semibold">
                  <span className="font-mono text-[12px] text-muted">{r.id}</span> {r.title}
                </span>
                <span className="block text-xs text-muted">
                  {r.status !== 'Approved'
                    ? `${r.status} — not eligible until approved`
                    : open > 0
                      ? `${open} criteri${open === 1 ? 'on' : 'a'} without a scenario`
                      : 'Fully covered'}
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      {!rows.some((x) => x.eligible) && (
        <p className="mt-3 text-sm text-muted">Every approved requirement already has full scenario coverage.</p>
      )}
      <div className="mt-6 flex justify-end gap-3">
        <button className="btn-ghost" onClick={onClose}>
          Cancel
        </button>
        <button
          className="btn-primary"
          disabled={busy || picked.size === 0 || !rows.some((x) => x.eligible && picked.has(x.r.id))}
          onClick={() => onGenerate(rows.filter((x) => x.eligible && picked.has(x.r.id)).map((x) => x.r.id))}
        >
          Generate
        </button>
      </div>
    </Modal>
  )
}

/* ───────── import / export ───────── */
export function ImportExportModal({
  busy,
  onClose,
  onImport,
}: {
  busy: boolean
  onClose: () => void
  onImport: (file: File, mode: 'merge' | 'replace') => void
}) {
  const [file, setFile] = useState<File | null>(null)
  const [mode, setMode] = useState<'merge' | 'replace'>('merge')

  return (
    <Modal title="Import / Export" onClose={onClose}>
      <h3 className="text-sm font-semibold">Export</h3>
      <p className="mb-3 mt-1 text-xs text-muted">Download scenarios and test cases to share or back up.</p>
      <div className="flex flex-wrap gap-2">
        <a className="btn-ghost" href={testDesignApi.exportBundleUrl()} download>
          <Download size={15} /> Bundle (JSON)
        </a>
        <a className="btn-ghost" href={testDesignApi.exportCasesUrl('csv')} download>
          <Download size={15} /> Test cases (CSV)
        </a>
      </div>

      <h3 className="mt-6 text-sm font-semibold">Import</h3>
      <p className="mb-3 mt-1 text-xs text-muted">Upload a bundle exported from here. Imported items get new IDs.</p>
      <input
        type="file"
        accept=".json,application/json"
        onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        className="block w-full text-sm file:mr-3 file:rounded-xl file:border file:border-line file:bg-surface file:px-3 file:py-2 file:text-[13px] file:font-semibold"
      />
      <fieldset className="mt-4 space-y-2 text-sm">
        <legend className="sr-only">Import mode</legend>
        <label className="flex items-center gap-2">
          <input type="radio" name="mode" checked={mode === 'merge'} onChange={() => setMode('merge')} className="accent-[rgb(var(--brand))]" />
          Add to existing scenarios
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="mode" checked={mode === 'replace'} onChange={() => setMode('replace')} className="accent-[rgb(var(--brand))]" />
          Replace all scenarios and test cases
        </label>
      </fieldset>
      {mode === 'replace' && (
        <p className="mt-2 text-xs text-danger">Replace removes every current scenario and test case first.</p>
      )}
      <div className="mt-6 flex justify-end gap-3">
        <button className="btn-ghost" onClick={onClose}>
          Close
        </button>
        <button className="btn-primary" disabled={!file || busy} onClick={() => file && onImport(file, mode)}>
          Import
        </button>
      </div>
    </Modal>
  )
}
