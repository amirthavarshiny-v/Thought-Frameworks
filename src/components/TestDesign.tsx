import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowDownUp, ArrowRight, Download, GitMerge, RotateCw, Sparkles, WifiOff } from 'lucide-react'
import type { Requirement, Scenario, TestCase, TestCaseChanges, TestDesignSummary } from '../types'
import { errorMessage, testDesignApi as api } from '../lib/api'
import { useCountUp } from '../lib/hooks'
import { Pill, SectionHeader, Skeleton } from './ui'
import { CaseModal, GenerateModal, ImportExportModal, ScenarioModal } from './TestDesignModals'

interface Loaded {
  summary: TestDesignSummary
  requirements: Requirement[]
  scenarios: Scenario[]
  cases: TestCase[]
}

const WORKFLOW = ['Approved requirement', 'AI scenario generation', 'Human review', 'Test case generation', 'Approval']

function Metric({ label, value, suffix = '', caption }: { label: string; value: number; suffix?: string; caption: string }) {
  const shown = useCountUp(value)
  return (
    <div className="card p-5">
      <div className="text-[13px] font-semibold text-muted">{label}</div>
      <div className="tabular mt-2 font-display text-[40px] font-semibold leading-none tracking-tight">
        {shown}
        {suffix}
      </div>
      <div className="mt-2 text-xs font-medium text-ok">{caption}</div>
    </div>
  )
}

interface Props {
  onToast: (message: string) => void
  /** Called after any successful change so other panels (e.g. the audit log) can refresh. */
  onMutated: () => void
}

export default function TestDesign({ onToast, onMutated }: Props) {
  const [data, setData] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [scenarioId, setScenarioId] = useState<string | null>(null)
  const [caseId, setCaseId] = useState<string | null>(null)
  const [generateOpen, setGenerateOpen] = useState(false)
  const [ioOpen, setIoOpen] = useState(false)

  const load = useCallback(async (signal?: AbortSignal) => {
    const [summary, requirements, scenarios, cases] = await Promise.all([
      api.summary(signal),
      api.requirements(signal),
      api.scenarios(signal),
      api.testCases(signal),
    ])
    setData({ summary, requirements, scenarios, cases })
    setSelected((prev) => new Set([...prev].filter((id) => scenarios.some((s) => s.id === id))))
    setError(null)
  }, [])

  useEffect(() => {
    const ctrl = new AbortController()
    load(ctrl.signal).catch((e: unknown) => {
      if (!ctrl.signal.aborted) setError(errorMessage(e))
    })
    return () => ctrl.abort()
  }, [load])

  const retry = () => {
    setError(null)
    setData(null)
    load().catch((e: unknown) => setError(errorMessage(e)))
  }

  /** Runs a change, reloads the lists, and reports success or the server's error message. */
  const mutate = async <T,>(action: () => Promise<T>, success?: string | ((r: T) => string)) => {
    if (busy) return undefined
    setBusy(true)
    try {
      const result = await action()
      await load()
      onMutated()
      if (success) onToast(typeof success === 'function' ? success(result) : success)
      return result
    } catch (e) {
      onToast(errorMessage(e))
      return undefined
    } finally {
      setBusy(false)
    }
  }

  const requirementTitle = useMemo(
    () => new Map((data?.requirements ?? []).map((r) => [r.id, r.title])),
    [data?.requirements],
  )

  const scenario = data?.scenarios.find((s) => s.id === scenarioId) ?? null
  const testCase = data?.cases.find((c) => c.id === caseId) ?? null

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (!next.delete(id)) next.add(id)
      return next
    })

  const merge = async () => {
    const done = await mutate(() => api.mergeScenarios([...selected]), (s) => `Merged into ${s.id} — it’s back in review`)
    if (done) setSelected(new Set())
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-3xl">
          <div className="eyebrow mb-1.5">Quality engineering</div>
          <h2 className="font-display text-3xl font-semibold tracking-tight">Test Design &amp; Review</h2>
          <p className="mt-2 text-sm text-muted">
            Generate scenarios from approved, testable requirements. Review, edit, merge, remove, regenerate and approve
            scenarios; generate structured test cases with steps, expected results, priority and test data.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button className="btn-ghost" onClick={() => setIoOpen(true)} disabled={!data}>
            <ArrowDownUp size={15} /> Import / Export
          </button>
          <button className="btn-primary" onClick={() => setGenerateOpen(true)} disabled={!data}>
            <Sparkles size={15} /> Generate scenarios
          </button>
        </div>
      </div>

      {error && (
        <div className="card flex flex-col items-center gap-3 p-10 text-center">
          <WifiOff className="text-danger" size={28} />
          <div className="font-display text-lg font-semibold">Couldn’t load test design</div>
          <p className="text-sm text-muted">{error}</p>
          <button onClick={retry} className="btn-primary">
            <RotateCw size={15} /> Try again
          </button>
        </div>
      )}

      {!data && !error && (
        <div className="space-y-5" aria-busy="true" aria-label="Loading test design">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-32" />
            ))}
          </div>
          <Skeleton className="h-28" />
          <Skeleton className="h-80" />
        </div>
      )}

      {data && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Metric label="Approved requirements" value={data.summary.approvedRequirements} caption="Eligible for generation" />
            <Metric
              label="Test scenarios"
              value={data.summary.scenarios.total}
              caption={`${data.summary.scenarios.awaitingReview} awaiting review`}
            />
            <Metric label="Test cases" value={data.summary.testCases.total} caption="Structured test cases" />
            <Metric
              label="Scenario approval"
              value={data.summary.scenarioApprovalPct}
              suffix="%"
              caption={data.summary.scenarios.awaitingReview ? 'Human review in progress' : 'All scenarios approved'}
            />
          </div>

          <div className="card p-6">
            <h3 className="font-display text-lg font-semibold">Test design workflow</h3>
            <ol className="mt-4 flex flex-wrap items-center gap-2">
              {WORKFLOW.map((step, i) => (
                <li key={step} className="flex items-center gap-2">
                  <span className="rounded-xl border border-line bg-raised px-4 py-2 text-[13px] font-semibold">{step}</span>
                  {i < WORKFLOW.length - 1 && <ArrowRight size={16} className="text-muted" aria-hidden />}
                </li>
              ))}
            </ol>
          </div>

          <div className="grid gap-5 xl:grid-cols-12">
            <section className="card p-6 xl:col-span-8" aria-labelledby="td-scenarios">
              <SectionHeader
                title="Test scenarios"
                right={
                  selected.size >= 2 ? (
                    <button className="btn-ghost" onClick={merge} disabled={busy}>
                      <GitMerge size={15} /> Merge selected ({selected.size})
                    </button>
                  ) : undefined
                }
              />
              <span id="td-scenarios" className="sr-only">
                Test scenarios
              </span>
              {data.scenarios.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-line p-8 text-center text-sm text-muted">
                  No scenarios yet. Use “Generate scenarios” to create them from approved requirements.
                </p>
              ) : (
                <div className="max-h-[26rem] overflow-auto rounded-2xl border border-line">
                  <table className="w-full text-left text-sm">
                    <thead className="sticky top-0 z-10 bg-raised">
                      <tr className="eyebrow">
                        <th className="w-10 px-4 py-3" />
                        <th className="whitespace-nowrap px-2 py-3 font-medium">Scenario ID</th>
                        <th className="px-2 py-3 font-medium">Scenario</th>
                        <th className="px-2 py-3 font-medium">Requirement</th>
                        <th className="px-2 py-3 font-medium">Status</th>
                        <th className="px-4 py-3 font-medium">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.scenarios.map((s) => (
                        <tr key={s.id} className="border-t border-line transition-colors hover:bg-raised/60">
                          <td className="px-4 py-3">
                            <input
                              type="checkbox"
                              aria-label={`Select ${s.id} for merge`}
                              checked={selected.has(s.id)}
                              onChange={() => toggle(s.id)}
                              className="accent-[rgb(var(--brand))]"
                            />
                          </td>
                          <td className="whitespace-nowrap px-2 py-3 font-mono text-[12px]">{s.id}</td>
                          <td className="px-2 py-3 font-medium">{s.title}</td>
                          <td className="whitespace-nowrap px-2 py-3 font-mono text-[12px] text-muted" title={requirementTitle.get(s.requirementId)}>
                            {s.requirementId}
                          </td>
                          <td className="px-2 py-3">
                            <Pill tone={s.status === 'Approved' ? 'ok' : 'warn'}>{s.status}</Pill>
                          </td>
                          <td className="px-4 py-3">
                            <button className="btn-ghost !py-1.5" onClick={() => setScenarioId(s.id)}>
                              {s.status === 'Approved' ? 'Open' : 'Review'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="card flex flex-col p-6 xl:col-span-4" aria-labelledby="td-cases">
              <SectionHeader title="Test cases" />
              <span id="td-cases" className="sr-only">
                Test cases
              </span>
              {data.cases.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-line p-8 text-center text-sm text-muted">
                  No test cases yet. Open a scenario to generate them.
                </p>
              ) : (
                <ul className="max-h-[22rem] divide-y divide-line overflow-auto">
                  {data.cases.map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-3 py-3">
                      <span className="min-w-0 text-[13.5px]">
                        <span className="font-semibold">{c.id}</span> · {c.title}
                      </span>
                      <button className="btn-ghost shrink-0 !py-1.5" onClick={() => setCaseId(c.id)}>
                        Open
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-5">
                <a
                  className={`btn-ghost ${data.cases.length === 0 ? 'pointer-events-none opacity-50' : ''}`}
                  href={api.exportCasesUrl('csv')}
                  download
                  aria-disabled={data.cases.length === 0}
                >
                  <Download size={15} /> Export test cases
                </a>
              </div>
            </section>
          </div>

          {scenario && (
            <ScenarioModal
              key={`${scenario.id}:${scenario.updatedAt}:${data.cases.filter((c) => c.scenarioId === scenario.id).length}`}
              scenario={scenario}
              cases={data.cases.filter((c) => c.scenarioId === scenario.id)}
              requirementTitle={requirementTitle.get(scenario.requirementId)}
              busy={busy}
              onClose={() => setScenarioId(null)}
              onRename={(title) => mutate(() => api.renameScenario(scenario.id, title), 'Scenario updated')}
              onApprove={() => mutate(() => api.approveScenario(scenario.id), `${scenario.id} approved`)}
              onDelete={async () => {
                const ok = await mutate(() => api.deleteScenario(scenario.id).then(() => true), `${scenario.id} removed`)
                if (ok) setScenarioId(null)
              }}
              onGenerateCases={(replace) =>
                mutate(
                  () => api.generateCases(scenario.id, replace),
                  (created) => (created.length ? `Generated ${created.length} test case(s)` : 'Nothing new to generate'),
                )
              }
              onOpenCase={(id) => {
                setScenarioId(null)
                setCaseId(id)
              }}
            />
          )}

          {testCase && (
            <CaseModal
              key={`${testCase.id}:${testCase.updatedAt}`}
              testCase={testCase}
              busy={busy}
              onClose={() => setCaseId(null)}
              onSave={(changes: TestCaseChanges) => mutate(() => api.updateCase(testCase.id, changes), 'Test case saved')}
              onApprove={() => mutate(() => api.approveCase(testCase.id), `${testCase.id} approved`)}
              onDelete={async () => {
                const ok = await mutate(() => api.deleteCase(testCase.id).then(() => true), `${testCase.id} removed`)
                if (ok) setCaseId(null)
              }}
            />
          )}

          {generateOpen && (
            <GenerateModal
              requirements={data.requirements}
              scenarios={data.scenarios}
              busy={busy}
              onClose={() => setGenerateOpen(false)}
              onGenerate={async (ids) => {
                const r = await mutate(
                  () => api.generateScenarios(ids),
                  (res) =>
                    res.created.length
                      ? `Generated ${res.created.length} scenario(s) for review`
                      : 'No uncovered criteria — nothing to generate',
                )
                if (r) setGenerateOpen(false)
              }}
            />
          )}

          {ioOpen && (
            <ImportExportModal
              busy={busy}
              onClose={() => setIoOpen(false)}
              onImport={async (file, mode) => {
                const r = await mutate(
                  () => api.importFile(file, mode),
                  (res) => `Imported ${res.scenariosImported} scenario(s) and ${res.testCasesImported} test case(s)`,
                )
                if (r) setIoOpen(false)
              }}
            />
          )}
        </>
      )}
    </div>
  )
}
