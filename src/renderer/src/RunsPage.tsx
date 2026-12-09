import { useEffect, useMemo, useState } from 'react'
import { Activity } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { UiState, WorkflowArtifact, WorkflowLogEntry } from '../../shared/types'
import { ResultWorkbench } from './components/ResultWorkbench'
import i18n from './i18n'

type RunLog = {
  id: string
  workflowId: string
  at: number
  ok: boolean
  cancelled?: boolean
  durationMs?: number
  targetUrl?: string
  node?: string
  title?: string
  error?: string
  screenshot?: string
  outputs?: Record<string, unknown>
  files?: string[]
  artifacts?: WorkflowArtifact[]
  logs?: WorkflowLogEntry[]
}

export function RunsPage({ state: external, tabUrl }: { state?: UiState; tabUrl?: string }) {
  useTranslation()
  const filterId = tabUrl && tabUrl.includes('workflow=') ? tabUrl.split('workflow=')[1] : undefined
  const [local, setLocal] = useState<UiState | null>(null)
  const [runs, setRuns] = useState<RunLog[]>([])
  const [statusFilter, setStatusFilter] = useState<'all' | 'ok' | 'failed'>('all')

  useEffect(() => {
    if (external) return
    void window.browser.getState().then(setLocal)
    return window.browser.onState(setLocal)
  }, [external])

  const state = external ?? local
  useEffect(() => {
    let alive = true
    void window.browser
      .listRuns(filterId)
      .then((items) => {
        if (alive) setRuns(items as RunLog[])
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [state?.runRevision, state?.workflows.length, filterId])

  const workflowNames = useMemo(() => new Map((state?.workflows ?? []).map((w) => [w.id, w.name])), [state?.workflows])
  if (!state) return <div className="h-full bg-bp-canvas" />

  const nameOf = (id: string): string => workflowNames.get(id) || id
  const passedCount = runs.filter((r) => r.ok && !r.cancelled).length
  const failedCount = runs.length - passedCount
  const visible = runs.filter((r) =>
    statusFilter === 'all' ? true : statusFilter === 'ok' ? r.ok && !r.cancelled : !r.ok || Boolean(r.cancelled)
  )

  return (
    <div className="h-full overflow-y-auto bg-bp-canvas text-foreground">
      <div className="border-b border-border/80 bg-bp-surface/70 px-6 py-4">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-xl bg-bp-agent/12 text-bp-agent">
              <Activity className="size-4" />
            </span>
            <div>
              <h1 className="text-base font-semibold">
                {filterId ? i18n.t('main.runs.titleWith', { name: nameOf(filterId) }) : i18n.t('main.runs.title')}
              </h1>
            </div>
          </div>

          <div className="inline-flex rounded-xl border border-border/80 bg-bp-canvas p-1 text-xs">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${
                statusFilter === 'all' ? 'bg-bp-surface text-foreground' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {i18n.t('marketPage.all')} ({runs.length})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('ok')}
              className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${
                statusFilter === 'ok' ? 'bg-bp-surface text-bp-success' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {i18n.t('workflow.run.ok')} ({passedCount})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('failed')}
              className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${
                statusFilter === 'failed' ? 'bg-bp-surface text-destructive' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {i18n.t('workflow.run.failed')} ({failedCount})
            </button>
          </div>
        </div>
      </div>

      <div className="mx-auto grid max-w-3xl gap-3 px-6 py-6">
        {visible.length === 0 && (
          <div className="grid place-items-center gap-2 rounded-2xl border border-dashed border-border bg-bp-surface py-16 text-center">
            <Activity className="size-6 text-muted-foreground/50" />
            <p className="text-sm text-muted-foreground">{i18n.t('main.runs.empty')}</p>
          </div>
        )}

        {visible.map((run) => {
          const canOpenFlow = workflowNames.has(run.workflowId)
          return (
            <ResultWorkbench
              key={run.id}
              result={{ ...run, runId: run.id, workflow: run.workflowId }}
              workflowName={nameOf(run.workflowId)}
              timestamp={run.at}
              onOpenCanvas={canOpenFlow ? () => void window.browser.openWorkflow(run.workflowId) : undefined}
            />
          )
        })}
      </div>
    </div>
  )
}
