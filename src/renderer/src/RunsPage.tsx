import { useEffect, useMemo, useState } from 'react'
import { Activity } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { UiState, WorkflowArtifact, WorkflowLogEntry } from '../../shared/types'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { ResultWorkbench } from './components/ResultWorkbench'
import i18n from './i18n'

type RunLog = {
  id: string
  workflowId: string
  taskId?: string
  taskName?: string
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
    <div className="bp-scroll-page h-full overflow-y-auto bg-bp-canvas text-foreground">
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

          <SegmentedControl
            size="sm"
            value={statusFilter}
            onValueChange={setStatusFilter}
            options={[
              {
                value: 'all',
                label: (
                  <span className="tabular-nums">
                    {i18n.t('marketPage.all')} ({runs.length})
                  </span>
                )
              },
              {
                value: 'ok',
                activeClassName: 'text-bp-success',
                label: (
                  <span className="tabular-nums">
                    {i18n.t('workflow.run.ok')} ({passedCount})
                  </span>
                )
              },
              {
                value: 'failed',
                activeClassName: 'text-destructive',
                label: (
                  <span className="tabular-nums">
                    {i18n.t('workflow.run.failed')} ({failedCount})
                  </span>
                )
              }
            ]}
          />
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
          const baseName = nameOf(run.workflowId)
          const labelName = run.taskName && run.taskName !== baseName ? `${baseName} · ${run.taskName}` : baseName
          return (
            <ResultWorkbench
              key={run.id}
              result={{ ...run, runId: run.id, workflow: run.workflowId }}
              workflowName={labelName}
              timestamp={run.at}
            />
          )
        })}
      </div>
    </div>
  )
}
